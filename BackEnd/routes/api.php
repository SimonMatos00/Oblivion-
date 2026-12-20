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
$rotas = ['/api/concluir'=>'POST','/api/push'=>'POST','/api/push-chave'=>'GET','/api/capa'=>'GET','/api/excluir'=>'POST','/api/health'=>'GET', '/api/sessao'=>'GET', '/api/login'=>'POST',
          '/api/cadastro'=>'POST', '/api/sair'=>'POST', '/api/notas'=>'PUT', '/api/conta'=>'PUT'];
if (!isset($rotas[$path])) resposta(['error'=>'Rota inexistente'], 404);
if ($rotas[$path] !== $metodo) resposta(['error'=>'Método inválido'], 405);
if ($path === '/api/health') resposta(['app'=>'Oblivion','status'=>'ok']);

require_once __DIR__ . '/../Cadastro.php';
require_once __DIR__ . '/../Push.php';
if ($path === '/api/push-chave') resposta(['chave'=>Push::chave()]);
$etapa = 'sessao';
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
    require_once __DIR__ . '/../conexao.php';
    $etapa = 'conexao';
    $db = conectar($producao);
    $etapa = 'autenticacao';
    $cadastro = new Cadastro($db);
    $pushId = (string)($_COOKIE['OBLIVION_PUSH'] ?? '');
    $pushCookie = static function(string $value = '') use ($producao): void {
        setcookie('OBLIVION_PUSH',$value,['expires'=>$value ? time()+31536000 : 1,'path'=>'/api',
            'httponly'=>true,'secure'=>$producao || !empty($_SERVER['HTTPS']),'samesite'=>'Strict']);
    };
    if ($path === '/api/sair') {
        Push::remover($db,$pushId);
        $pushCookie();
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
        if ($pushId) {
            $db->prepare('DELETE FROM push_inscricoes WHERE dispositivo=? AND usuario<>?')->execute([$pushId,$id]);
        }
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
    $etapa = 'operacao';
    if ($path === '/api/push') {
        try {
            if (($dados['ativo'] ?? null) === false) {
                Push::remover($db,$pushId);
                if (is_string($dados['endpoint'] ?? null)) {
                    $db->prepare('DELETE FROM push_inscricoes WHERE dispositivo=? AND usuario=?')
                        ->execute([hash('sha256',$dados['endpoint']),$id]);
                }
                $pushCookie();
            } else {
                $novo = Push::registrar($db,$id,$dados);
                if ($novo !== $pushId) Push::remover($db,$pushId);
                $pushCookie($novo);
            }
        } catch (InvalidArgumentException $e) {
            resposta(['error'=>$e->getMessage()],422);
        }
        resposta(['ok'=>true]);
    }
    if ($path === '/api/capa') $cadastro->capa($id,$_GET['tipo'] ?? null);
    if ($path === '/api/excluir') {
        $cadastro->excluir($id,$dados['senha'] ?? null);
        $pushCookie();
        $cookie();
        session_destroy();
        setcookie('OBLIVION','',time()-3600,'/api');
        resposta(['ok'=>true]);
    }
    if ($path === '/api/conta') {
        $antes = $_SESSION['revisao'];
        $cadastro->configurar($id, $dados);
        if ($_SESSION['revisao'] !== $antes) {
            if (is_file(Push::READY)) $db->prepare('DELETE FROM push_inscricoes WHERE usuario=?')->execute([$id]);
            $pushCookie();
            $cookie();
            $_SESSION['id'] = $id;
        }
    }
    if ($path === '/api/notas' || $path === '/api/concluir') {
        $etapa = 'salvar_notas';
        $notify = $path === '/api/concluir'
            ? $cadastro->concluir($id, $dados, is_file(Push::READY))
            : $cadastro->salvar($id, $dados, is_file(Push::READY));
        if ($notify && !@touch(Push::DIRTY)) error_log('Oblivion: falha ao sinalizar a fila de avisos');
        if ($path === '/api/concluir') resposta(['ok'=>true]);
    }
    $etapa = 'recarregar';
    resposta(['user'=>$cadastro->carregar($id)]);
} catch (Throwable $erro) {
    // Não registrar consultas, credenciais ou conteúdo dos lembretes.
    error_log(sprintf('Oblivion %s %s etapa=%s erro=%s codigo=%s arquivo=%s:%d',
        $metodo,$path,$etapa,get_class($erro),$erro->getCode(),basename($erro->getFile()),$erro->getLine()));
    $mensagem = 'Não foi possível acessar a conta.';
    if ($path === '/api/notas') {
        $mensagem = $etapa === 'recarregar'
            ? 'Dados salvos. Recarregue a página para atualizar a lista.'
            : 'Não foi possível salvar as notas e os lembretes. Tente novamente.';
    }
    resposta(['error'=>$mensagem], 500);
}
