<?php
declare(strict_types=1);

final class Cadastro
{
    private const LIMITE = 32000000;
    private const CAPAS = ['geral', 'notas_capa', 'lembretes'];

    public function __construct(private PDO $db)
    {
        // Em produção, o esquema é instalado pelo script postgres.sql.
        if ($db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql') return;
        $db->exec('PRAGMA foreign_keys = ON');
        $db->exec('CREATE TABLE IF NOT EXISTS usuarios (
            id INTEGER PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            senha TEXT NOT NULL,
            notas TEXT NOT NULL DEFAULT "[]",
            versao INTEGER NOT NULL DEFAULT 0
        )');
        $db->exec('CREATE TABLE IF NOT EXISTS dispositivos (
            token_hash TEXT PRIMARY KEY,
            usuario INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
            revisao INTEGER NOT NULL,
            expira INTEGER NOT NULL
        )');
        $colunas = $db->query('PRAGMA table_info(usuarios)')->fetchAll(PDO::FETCH_COLUMN, 1);
        foreach (self::CAPAS as $campo) {
            if (!in_array($campo, $colunas, true)) $db->exec("ALTER TABLE usuarios ADD COLUMN $campo TEXT");
        }
        if (!in_array('capas_versao', $colunas, true)) {
            $db->exec('ALTER TABLE usuarios ADD COLUMN capas_versao INTEGER NOT NULL DEFAULT 0');
        }
        if (!in_array('foto', $colunas, true)) {
            $db->exec('ALTER TABLE usuarios ADD COLUMN foto TEXT');
        }
        if (!in_array('nome', $colunas, true)) {
            $db->exec("ALTER TABLE usuarios ADD COLUMN nome TEXT NOT NULL DEFAULT ''");
        }
        if (!in_array('tema', $colunas, true)) {
            $db->exec("ALTER TABLE usuarios ADD COLUMN tema TEXT NOT NULL DEFAULT 'escuro'");
        }
        if (!in_array('revisao', $colunas, true)) {
            $db->exec('ALTER TABLE usuarios ADD COLUMN revisao INTEGER NOT NULL DEFAULT 0');
        }
    }

    public function lembrar(int $id, int $revisao, int $expira): string
    {
        $token = bin2hex(random_bytes(32));
        $this->db->prepare('DELETE FROM dispositivos WHERE expira<=?')->execute([time()]);
        $this->db->prepare('INSERT INTO dispositivos(token_hash,usuario,revisao,expira) VALUES (?,?,?,?)')
            ->execute([hash('sha256',$token),$id,$revisao,$expira]);
        return $token;
    }

    public function recuperar(string $token): ?array
    {
        $stmt = $this->db->prepare('SELECT d.usuario, d.revisao FROM dispositivos d
            JOIN usuarios u ON u.id=d.usuario AND u.revisao=d.revisao
            WHERE d.token_hash=? AND d.expira>?');
        $stmt->execute([hash('sha256',$token),time()]);
        return $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    public function esquecer(string $token): void
    {
        $this->db->prepare('DELETE FROM dispositivos WHERE token_hash=?')->execute([hash('sha256',$token)]);
    }

    private function nome(mixed $valor): string
    {
        $nome = is_string($valor) ? trim($valor) : '';
        if (!preg_match('/^[^[:cntrl:]]{1,40}$/uD', $nome)) {
            resposta(['error'=>'Informe um nome de até 40 caracteres.'], 422);
        }
        return $nome;
    }

    private function tamanho(?string $exceto = null): string
    {
        $partes = [];
        foreach (['notas','foto', ...self::CAPAS] as $campo) {
            if ($campo === $exceto) continue;
            $bytes = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql'
                ? "octet_length($campo)" : "length(CAST($campo AS BLOB))";
            $partes[] = "COALESCE($bytes,0)";
        }
        return implode('+', $partes);
    }

    private function gravar(int $id, string $campo, ?string $valor, ?int $versao = null, bool $reagendar = false): bool
    {
        $extra = $campo === 'notas' ? ',versao=versao+1' :
            ($campo === 'foto' ? '' : ',capas_versao=capas_versao+1');
        $restante = self::LIMITE - strlen($valor ?? '');
        $sql = "UPDATE usuarios SET $campo=?$extra WHERE id=? AND (" . $this->tamanho($campo) . ") <= $restante";
        $args = [$valor, $id];
        if ($versao !== null) {
            $sql .= ' AND versao=?';
            $args[] = $versao;
        }
        if ($reagendar && $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql') {
            // A fila só muda se a gravação passar pelos controles de cota e versão.
            $stmt = $this->db->prepare("WITH gravado AS ($sql RETURNING id),
                fila AS (
                    UPDATE push_inscricoes SET proximo=0, versao=versao+1
                    WHERE usuario IN (SELECT id FROM gravado) RETURNING 1
                )
                SELECT (SELECT count(*) FROM fila) FROM gravado");
            $stmt->execute($args);
            $total = $stmt->fetchColumn();
            if ($total !== false) return (int)$total > 0;
        } else {
            $stmt = $this->db->prepare($sql);
            $stmt->execute($args);
            if ($stmt->rowCount()) return false;
        }
        if ($versao !== null) {
            $check = $this->db->prepare('SELECT versao FROM usuarios WHERE id=?');
            $check->execute([$id]);
            if ((int)$check->fetchColumn() !== $versao) resposta(['error'=>'As notas mudaram em outra aba. Recarregue antes de salvar.'],409);
        }
        resposta(['error'=>'Espaço insuficiente. Apague uma anotação, um lembrete ou uma imagem para liberar espaço.'], 413);
    }

    public function capa(int $id, mixed $campo): never
    {
        if (!in_array($campo, self::CAPAS, true)) resposta(['error'=>'Capa inválida'],404);
        $stmt = $this->db->prepare("SELECT $campo FROM usuarios WHERE id=?");
        $stmt->execute([$id]);
        $imagem = $stmt->fetchColumn();
        if (!$imagem) resposta(['error'=>'Sem capa'],404);
        header('Content-Type: image/jpeg');
        header('X-Content-Type-Options: nosniff');
        echo base64_decode($imagem);
        exit;
    }

    public function excluir(int $id, mixed $senha): void
    {
        $stmt = $this->db->prepare('SELECT senha FROM usuarios WHERE id=?');
        $stmt->execute([$id]);
        $hash = $stmt->fetchColumn();
        if (!$hash || !is_string($senha) || strlen($senha)>72 || str_contains($senha, "\0") || !password_verify($senha, $hash)) {
            resposta(['error'=>'Senha atual incorreta.'],422);
        }
        $stmt = $this->db->prepare('DELETE FROM usuarios WHERE id=? AND senha=?');
        $stmt->execute([$id,$hash]);
        if (!$stmt->rowCount()) resposta(['error'=>'Entre novamente.'],401);
    }

    public function configurar(int $id, array $dados): void
    {
        if (isset($dados['capa'])) {
            $campo = $dados['capa'];
            if (!in_array($campo, self::CAPAS, true) || !array_key_exists('imagem',$dados)) resposta(['error'=>'Capa inválida.'],422);
            $imagem = $dados['imagem'];
            if ($imagem !== null) {
                $bytes = is_string($imagem) && strlen($imagem)<=1500000 ? base64_decode($imagem,true) : false;
                $info = $bytes ? @getimagesizefromstring($bytes) : false;
                if (!$info || $info[2] !== IMAGETYPE_JPEG || max($info[0],$info[1]) > 1920) resposta(['error'=>'Imagem inválida ou muito grande.'],422);
                $imagem = base64_encode($bytes);
            }
            $this->gravar($id,$campo,$imagem);
        } elseif (array_key_exists('foto', $dados)) {
            $foto = $dados['foto'];
            if ($foto !== null) {
                $prefixo = 'data:image/jpeg;base64,';
                $bytes = is_string($foto) && strlen($foto) <= 350000 && str_starts_with($foto, $prefixo)
                    ? base64_decode(substr($foto, strlen($prefixo)), true) : false;
                $info = $bytes ? @getimagesizefromstring($bytes) : false;
                if (!$info || $info[2] !== IMAGETYPE_JPEG || $info[0] !== 320 || $info[1] !== 320) {
                    resposta(['error'=>'Foto inválida. Escolha outra imagem.'], 422);
                }
                $foto = $prefixo . base64_encode($bytes);
            }
            $this->gravar($id,'foto',$foto);
        } elseif (isset($dados['nome'])) {
            $this->db->prepare('UPDATE usuarios SET nome=? WHERE id=?')->execute([$this->nome($dados['nome']), $id]);
        } elseif (in_array($dados['tema'] ?? null, ['claro','escuro'], true)) {
            $this->db->prepare('UPDATE usuarios SET tema=? WHERE id=?')->execute([$dados['tema'], $id]);
        } else {
            $atual = $dados['atual'] ?? null;
            $nova = $dados['nova'] ?? null;
            if (!is_string($atual) || !is_string($nova) || $nova === $atual ||
                strlen($nova) > 72 || str_contains($nova, "\0") || !preg_match('/^.{8,}$/us', $nova)) {
                resposta(['error'=>'Use uma senha diferente, com pelo menos 8 caracteres e até 72 bytes.'], 422);
            }
            $stmt = $this->db->prepare('SELECT senha FROM usuarios WHERE id=?');
            $stmt->execute([$id]);
            $hash = $stmt->fetchColumn();
            if (!$hash || !password_verify($atual, $hash)) resposta(['error'=>'Senha atual incorreta.'], 422);
            $stmt = $this->db->prepare('UPDATE usuarios SET senha=?, revisao=revisao+1 WHERE id=? AND senha=?');
            $stmt->execute([password_hash($nova, PASSWORD_DEFAULT), $id, $hash]);
            if (!$stmt->rowCount()) resposta(['error'=>'Entre novamente.'], 401);
            session_regenerate_id(true);
            $_SESSION['revisao']++;
            $this->db->prepare('DELETE FROM dispositivos WHERE usuario=?')->execute([$id]);
        }
    }

    public function revisao(int $id): int
    {
        $stmt = $this->db->prepare('SELECT revisao FROM usuarios WHERE id=?');
        $stmt->execute([$id]);
        $versao = $stmt->fetchColumn();
        if ($versao === false) resposta(['error'=>'Entre novamente.'],401);
        return (int) $versao;
    }

    public function autenticar(string $email, string $senha, bool $novo, mixed $nome = null): int
    {
        $email = strtolower(trim($email));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254) {
            resposta(['error' => 'Informe um e-mail válido.'], 422);
        }
        if (strlen($senha) > 72 || str_contains($senha, "\0") || !preg_match('/^.{8,}$/us', $senha)) {
            resposta(['error' => 'Use pelo menos 8 caracteres e até 72 bytes na senha.'], 422);
        }
        if ($novo) {
            $stmt = $this->db->prepare('INSERT INTO usuarios(email,senha,nome,revisao) VALUES (?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id');
            $stmt->execute([$email, password_hash($senha, PASSWORD_DEFAULT), $this->nome($nome),random_int(1,2000000000)]);
            $id = $stmt->fetchColumn();
            if ($id === false) resposta(['error' => 'E-mail já cadastrado. Entre na sua conta.'], 409);
            return (int) $id;
        }
        $stmt = $this->db->prepare('SELECT id,senha FROM usuarios WHERE email=?');
        $stmt->execute([$email]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$user || !password_verify($senha, $user['senha'])) {
            resposta(['error' => 'E-mail ou senha incorretos.'], 401);
        }
        return (int) $user['id'];
    }

    public function carregar(int $id): array
    {
        $stmt = $this->db->prepare('SELECT id,email,nome,tema,foto,notas,versao,capas_versao,
            geral IS NOT NULL AS geral, notas_capa IS NOT NULL AS notas_capa, lembretes IS NOT NULL AS lembretes, ' .
            $this->tamanho() . ' AS usado FROM usuarios WHERE id=?');
        $stmt->execute([$id]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$user) resposta(['error' => 'Entre novamente.'], 401);
        $user['limite'] = self::LIMITE;
        $user['capas'] = [];
        foreach (self::CAPAS as $campo) {
            if ($user[$campo]) $user['capas'][$campo] = "/api/capa?tipo=$campo&v=" . $user['capas_versao'];
            unset($user[$campo]);
        }
        $user['notas'] = json_decode($user['notas'], true);
        return $user;
    }

    public function concluir(int $id, array $dados, bool $reagendar): bool
    {
        if (!is_string($dados['item'] ?? null) || !is_string($dados['due'] ?? null) || $dados['due'] === '') {
            resposta(['error'=>'Lembrete inválido.'],422);
        }
        $stmt = $this->db->prepare('SELECT notas, versao FROM usuarios WHERE id=?');
        $stmt->execute([$id]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) resposta(['error'=>'Entre novamente.'],401);
        $notas = json_decode($row['notas'],true,512,JSON_THROW_ON_ERROR);
        foreach ($notas as $index=>$item) {
            if ($item['id'] !== $dados['item'] || $item['due'] !== $dados['due']) continue;
            if (!empty($item['done'])) return false;
            $notas[$index]['done'] = true;
            return $this->salvar($id,['notas'=>$notas,'versao'=>$row['versao']],$reagendar);
        }
        resposta(['error'=>'O lembrete foi alterado ou excluído.'],409);
    }

    public function salvar(int $id, array $dados, bool $reagendar = false): bool
    {
        $notas = $dados['notas'] ?? null;
        if (!is_array($notas) || !array_is_list($notas)) resposta(['error' => 'Lista inválida.'], 422);
        foreach ($notas as $nota) {
            $minutos = $nota['lead'] ?? 0;
            if (!is_int($minutos) || $minutos < 0 || $minutos > 525600) {
                resposta(['error'=>'Intervalo de aviso inválido.'], 422);
            }
            foreach (['hourly', 'done'] as $campo) {
                if (isset($nota[$campo]) && !is_bool($nota[$campo])) {
                    resposta(['error'=>'Opção de lembrete inválida.'], 422);
                }
            }
            if (!is_string($nota['notes'] ?? '')) resposta(['error' => 'Anotações inválidas.'], 422);
            foreach (['id','title','body','due'] as $campo) {
                if (!is_string($nota[$campo] ?? null)) resposta(['error' => 'Nota inválida.'], 422);
            }
        }
        return $this->gravar($id,'notas',json_encode($notas,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),
            (int)($dados['versao'] ?? -1),$reagendar);
    }
}
