<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit(1);
require dirname(__DIR__).'/Push.php';
require dirname(__DIR__).'/vendor/autoload.php';

use Minishlink\WebPush\{Subscription,VAPID,WebPush};
use GuzzleHttp\{Client,Handler\MockHandler,Psr7\Response};

function verificar(bool $ok,string $nome): void {
    if (!$ok) throw new RuntimeException($nome);
}

$due = strtotime('2026-10-23 12:00 UTC');
$item = ['id'=>'abc','due'=>'2026-10-23T09:00','title'=>'Exemplo','body'=>'Conteúdo do aviso','hourly'=>true,'lead'=>10];
$row = ['usuario'=>8,'inicio'=>$due-3600,'fuso'=>'America/Sao_Paulo','enviados'=>'{}'];
[$msgs,,$next] = Push::planejar([$item],$row,$due-900);
verificar(!$msgs && $next===$due-600,'próxima execução');
foreach ([-600,0,3600,7200] as $delta) {
    [$msgs,,$next] = Push::planejar([$item],$row,$due+$delta+15);
    verificar(count($msgs)===1 && $next===$due+($delta<0 ? 0 : $delta+3600),'aviso ou repetição');
    $message = reset($msgs);
    verificar($message['payload']['title']===$item['title'] && $message['payload']['body']===$item['body'],'título e texto');
    verificar($message['payload']['data'] === ['id'=>8,'item'=>'abc','due'=>$item['due']],'ação da notificação');
    $row['enviados'] = json_encode([key($msgs)=>$message['slot']]);
    verificar(!Push::planejar([$item],$row,$due+$delta+55)[0],'duplicação');
}
verificar(!Push::planejar([$item+['done'=>true]],$row,$due)[0],'concluído');
verificar(!Push::planejar([], $row,$due)[0],'excluído');
$sub = ['endpoint'=>'https://fcm.googleapis.com/fcm/send/test',
    'keys'=>['p256dh'=>VAPID::createVapidKeys()['publicKey'],
        'auth'=>rtrim(strtr(base64_encode(random_bytes(16)),'+/','-_'),'=')]];
try {
    Push::validar(['endpoint'=>'https://example.org/test']+$sub);
    throw new RuntimeException('destino inesperado');
} catch (InvalidArgumentException) {}
$sub = Subscription::create(Push::validar($sub));
$mock = new MockHandler([new Response(201),new Response(410)]);
$client = new WebPush(['VAPID'=>VAPID::createVapidKeys()+['subject'=>'https://example.org']],[],
    new Client(['handler'=>$mock,'allow_redirects'=>false]));
$report = $client->sendOneNotification($sub,json_encode($message['payload']));
verificar($report->isSuccess() && $mock->getLastRequest()->hasHeader('Authorization'),'envio simulado');
verificar($client->sendOneNotification($sub,'{}')->isSubscriptionExpired(),'inscrição expirada');
echo "OK: agendamento, fuso, repetição, deduplicação, cancelamento e entrega simulada.\n";
