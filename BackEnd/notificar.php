<?php
declare(strict_types=1);

use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;

if (PHP_SAPI !== 'cli') exit(1);
require __DIR__.'/Push.php';
require __DIR__.'/conexao.php';
require __DIR__.'/vendor/autoload.php';

umask(0077);
$lock = fopen(__DIR__.'/.push-lock','c');
if (!flock($lock, LOCK_EX|LOCK_NB)) exit;
$check = ($argv[1] ?? '') === '--check';
$wake = __DIR__.'/.push-next';
$now = time();
try {
    $keys = json_decode(file_get_contents(__DIR__.'/.vapid.json'),true,512,JSON_THROW_ON_ERROR);
    $keys['subject'] = 'https://oblivion-pearl.vercel.app';
    $client = new WebPush(['VAPID'=>$keys],[],new GuzzleHttp\Client([
        'allow_redirects'=>false,'connect_timeout'=>4,'timeout'=>10
    ]));
    $scheduled = is_file($wake) ? (int)file_get_contents($wake) : 0;
    if ($check || Push::chave() !== $keys['publicKey'] || is_file(Push::DIRTY) || $scheduled <= $now) {
        $scheduled = processarFila($client,$check,$wake);
    }
    // O cron pode iniciar no meio do minuto. Aguarde o próximo aviso sem reter conexão.
    if ($scheduled > $now && $scheduled < $now+60) {
        $delay = $scheduled - microtime(true);
        if ($delay > 0) usleep((int)ceil($delay*1000000));
        processarFila($client,false,$wake);
    }
    file_put_contents(Push::READY,$keys['publicKey'],LOCK_EX);
} catch (Throwable $error) {
    fwrite(STDERR,'Falha no agendador: '.get_class($error).' na linha '.$error->getLine().". Confira VAPID, DATABASE_URL e push.sql.\n");
    exit(1);
}

function processarFila(WebPush $client,bool $check,string $wake): int
{
    clearstatcache();
    $db = conectar(true);
    if ($check) {
        $db->query('SELECT dispositivo, usuario, assinatura, fuso, inicio, proximo, enviados, versao FROM push_inscricoes LIMIT 0');
        echo "Web Push: banco, biblioteca e configuração disponíveis. Nenhum envio realizado.\n";
        exit;
    }
    if (is_file($wake)) unlink($wake);
    if (is_file(Push::DIRTY)) unlink(Push::DIRTY);
    $now = time();
    $sql = 'SELECT p.*,u.notas FROM push_inscricoes p JOIN usuarios u ON u.id=p.usuario
            WHERE p.proximo<=? ORDER BY p.proximo LIMIT 50';
    $queue = $db->prepare($sql);
    $queue->execute([$now]);
    $update = $db->prepare('UPDATE push_inscricoes SET enviados=?, proximo=? WHERE dispositivo=? AND versao=?');
    $valid = $db->prepare('SELECT 1 FROM push_inscricoes WHERE dispositivo=? AND versao=?');
    while ($row = $queue->fetch(PDO::FETCH_ASSOC)) {
        $device = $row['dispositivo'];
        $version = $row['versao'];
        [$messages,$sent,$next] = Push::planejar(json_decode($row['notas'],true,512,JSON_THROW_ON_ERROR),$row,$now);
        foreach ($messages as $key=>$message) {
            $valid->execute([$device,$version]);
            if (!$valid->fetchColumn()) continue 2;
            try {
                $sub = Subscription::create(Push::validar(json_decode($row['assinatura'],true,512,JSON_THROW_ON_ERROR)));
                $report = $client->sendOneNotification($sub,json_encode($message['payload'],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES),
                    ['TTL'=>$message['ttl'],'urgency'=>'high']);
                if ($report->isSubscriptionExpired()) {
                    $db->prepare('DELETE FROM push_inscricoes WHERE dispositivo=? AND versao=?')->execute([$device,$version]);
                    continue 2;
                }
                if (!$report->isSuccess()) throw new RuntimeException('Envio recusado');
                $sent[$key] = $message['slot'];
                $update->execute([json_encode($sent),0,$device,$version]);
            } catch (Throwable $error) {
                error_log('Falha de entrega Web Push: '.get_class($error));
                $next = min($next, $now+120);
            }
        }
        $update->execute([json_encode($sent),$next,$device,$version]);
    }
    $next = $db->query('SELECT MIN(proximo) FROM push_inscricoes')->fetchColumn();
    $scheduled = min($now+21600,(int)($next ?? PHP_INT_MAX));
    file_put_contents($wake,(string)$scheduled,LOCK_EX);
    return $scheduled;
}
