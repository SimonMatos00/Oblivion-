<?php
declare(strict_types=1);

function resposta(array $dados, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($dados);
    exit;
}

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$metodo = $_SERVER['REQUEST_METHOD'];
$rotas = ['/api/capa'=>'GET','/api/excluir'=>'POST','/api/health'=>'GET', '/api/sessao'=>'GET', '/api/login'=>'POST',
          '/api/cadastro'=>'POST', '/api/sair'=>'POST', '/api/notas'=>'PUT', '/api/conta'=>'PUT'];
if (!isset($rotas[$path])) resposta(['error'=>'Rota inexistente'], 404);
if ($rotas[$path] !== $metodo) resposta(['error'=>'Método inválido'], 405);
if ($path === '/api/health') resposta(['app'=>'Oblivion','status'=>'ok']);

require_once __DIR__ . '/../Cadastro.php';
try {
    if ($metodo !== 'GET') {
        if (($_SERVER['HTTP_X_OBLIVION'] ?? '') !== '1') resposta(['error'=>'Requisição inválida'], 403);
        $dados = json_decode(file_get_contents('php://input'), true);
        if (!is_array($dados)) resposta(['error'=>'Dados inválidos'], 400);
    }
    $producao = defined('OBLIVION_PRODUCTION') || getenv('APP_ENV') === 'production';
    session_name('OBLIVION');
    session_start(['use_strict_mode'=>1, 'use_only_cookies'=>1, 'cookie_httponly'=>1,
        'cookie_samesite'=>'Strict', 'cookie_secure'=>$producao || !empty($_SERVER['HTTPS']), 'cookie_path'=>'/api']);
    $cookie = static function (string $valor = '', int $expira = 1) use ($producao): void {
        setcookie('OBLIVION_DEVICE', $valor, [
            'expires'=>$expira, 'path'=>'/api', 'httponly'=>true,
            'secure'=>$producao || !empty($_SERVER['HTTPS']), 'samesite'=>'Strict'
        ]);
    };
    $token = $_COOKIE['OBLIVION_DEVICE'] ?? '';
    $id = $_SESSION['id'] ?? null;
    if ($path === '/api/sessao' && !$id && !$token) resposta(['user'=>null]);
    if ($producao) {
        $url = parse_url(getenv('DATABASE_URL') ?: trim((string) @file_get_contents(__DIR__ . '/../.database-url')));
        if (!in_array($url['scheme'] ?? '', ['postgres', 'postgresql'], true)
            || !isset($url['host'], $url['path'], $url['user'], $url['pass'])) {
            throw new RuntimeException('DATABASE_URL inválida');
        }
        $dsn = sprintf('pgsql:host=%s;port=%d;dbname=%s;sslmode=verify-full;sslrootcert=/etc/ssl/certs/ca-certificates.crt',
            $url['host'], $url['port'] ?? 5432, ltrim($url['path'], '/'));
        $db = new PDO($dsn, rawurldecode($url['user']), rawurldecode($url['pass']));
    } else {
        $db = new PDO('sqlite:' . (getenv('OBLIVION_DB') ?: __DIR__ . '/../oblivion.sqlite'));
    }
    $cadastro = new Cadastro($db);
    if ($path === '/api/sair') {
        if ($token) $cadastro->esquecer($token);
        $cookie();
        session_destroy();
        setcookie('OBLIVION', '', time()-3600, '/api');
        resposta(['ok'=>true]);
    }
    if ($path === '/api/login' || $path === '/api/cadastro') {
        if (!is_string($dados['email'] ?? null) || !is_string($dados['senha'] ?? null)) {
            resposta(['error'=>'Preencha e-mail e senha.'], 422);
        }
        $id = $cadastro->autenticar($dados['email'], $dados['senha'], $path === '/api/cadastro', $dados['nome'] ?? null);
        session_regenerate_id(true);
        if ($token) $cadastro->esquecer($token);
        $_SESSION = [];
        $_SESSION['revisao'] = $cadastro->revisao($id);
        if (($dados['lembrar'] ?? false) === true) {
            $expira = time() + 30 * 86400;
            $cookie($cadastro->lembrar($id,$_SESSION['revisao'],$expira),$expira);
        } else {
            $cookie();
            $_SESSION['id'] = $id;
        }
    } else {
        // O acesso persistente depende do token válido em cada requisição.
        if (!$id && $token) {
            $dispositivo = $cadastro->recuperar($token);
            if ($dispositivo) {
                $id = (int)$dispositivo['usuario'];
                $_SESSION['revisao'] = (int)$dispositivo['revisao'];
            } else {
                $cookie();
            }
        }
        if (!$id && $path === '/api/sessao') resposta(['user'=>null]);
        if (!$id || ($metodo !== 'GET' && ($dados['id'] ?? null) !== $id)) {
            resposta(['error'=>'Sessão alterada. Entre novamente.'],401);
        }
        $_SESSION['revisao'] ??= 0;
        if ($_SESSION['revisao'] !== $cadastro->revisao($id)) {
            session_destroy();
            resposta(['error'=>'Sua senha mudou. Entre novamente.'], 401);
        }
    }
    if ($path === '/api/capa') $cadastro->capa($id,$_GET['tipo'] ?? null);
    if ($path === '/api/excluir') {
        $cadastro->excluir($id,$dados['senha'] ?? null);
        $cookie();
        session_destroy();
        setcookie('OBLIVION','',time()-3600,'/api');
        resposta(['ok'=>true]);
    }
    if ($path === '/api/conta') {
        $antes = $_SESSION['revisao'];
        $cadastro->configurar($id, $dados);
        if ($_SESSION['revisao'] !== $antes) {
            $cookie();
            $_SESSION['id'] = $id;
        }
    }
    if ($path === '/api/notas') $cadastro->salvar($id, $dados);
    resposta(['user'=>$cadastro->carregar($id)]);
} catch (Throwable $erro) {
    error_log($erro->getMessage());
    resposta(['error'=>'Não foi possível acessar a conta.'], 500);
}
