<?php
declare(strict_types=1);

final class Cadastro
{
    public function __construct(private PDO $db)
    {
        // Em produção, o esquema é instalado pelo script postgres.sql.
        if ($db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql') return;
        $db->exec('CREATE TABLE IF NOT EXISTS usuarios (
            id INTEGER PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            senha TEXT NOT NULL,
            notas TEXT NOT NULL DEFAULT "[]",
            versao INTEGER NOT NULL DEFAULT 0
        )');
        $colunas = $db->query('PRAGMA table_info(usuarios)')->fetchAll(PDO::FETCH_COLUMN, 1);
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

    private function nome(mixed $valor): string
    {
        $nome = is_string($valor) ? trim($valor) : '';
        if (!preg_match('/^[^[:cntrl:]]{1,40}$/uD', $nome)) {
            resposta(['error'=>'Informe um nome de até 40 caracteres.'], 422);
        }
        return $nome;
    }

    public function configurar(int $id, array $dados): void
    {
        if (array_key_exists('foto', $dados)) {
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
            $this->db->prepare('UPDATE usuarios SET foto=? WHERE id=?')->execute([$foto, $id]);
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
        }
    }

    public function revisao(int $id): int
    {
        $stmt = $this->db->prepare('SELECT revisao FROM usuarios WHERE id=?');
        $stmt->execute([$id]);
        return (int) $stmt->fetchColumn();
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
            $stmt = $this->db->prepare('INSERT INTO usuarios(email,senha,nome) VALUES (?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id');
            $stmt->execute([$email, password_hash($senha, PASSWORD_DEFAULT), $this->nome($nome)]);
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
        $stmt = $this->db->prepare('SELECT id,email,nome,tema,foto,notas,versao FROM usuarios WHERE id=?');
        $stmt->execute([$id]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$user) resposta(['error' => 'Entre novamente.'], 401);
        $user['notas'] = json_decode($user['notas'], true);
        return $user;
    }

    public function salvar(int $id, array $dados): void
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
        $stmt = $this->db->prepare('UPDATE usuarios SET notas=?,versao=versao+1 WHERE id=? AND versao=?');
        $stmt->execute([json_encode($notas), $id, $dados['versao'] ?? -1]);
        if (!$stmt->rowCount()) resposta(['error' => 'As notas mudaram em outra aba. Recarregue antes de salvar.'], 409);
    }
}
