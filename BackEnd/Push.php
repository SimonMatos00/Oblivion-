<?php
declare(strict_types=1);

final class Push
{
    public const READY = __DIR__ . '/.push-public';
    public const DIRTY = __DIR__ . '/.push-dirty';

    public static function chave(): ?string
    {
        if (!is_file(self::READY) || filemtime(self::READY) < time()-300) return null;
        return trim((string)file_get_contents(self::READY)) ?: null;
    }

    public static function validar(array $sub): array
    {
        $url = $sub['endpoint'] ?? null;
        $public = $sub['keys']['p256dh'] ?? null;
        $auth = $sub['keys']['auth'] ?? null;
        if (!is_string($url) || strlen($url)>4096 ||
            !preg_match('~^https://(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com)/[^\s#]+$~D', $url) ||
            !is_string($public) || !preg_match('/^[A-Za-z0-9_-]{87}$/D',$public) ||
            !is_string($auth) || !preg_match('/^[A-Za-z0-9_-]{22}$/D',$auth)) {
            throw new InvalidArgumentException('Inscrição incompatível.');
        }
        $point = base64_decode(strtr($public,'-_','+/'),true);
        $pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode(
            hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $point
        ),64,"\n") . "-----END PUBLIC KEY-----\n";
        if (!openssl_pkey_get_public($pem)) throw new InvalidArgumentException('Chave do dispositivo inválida.');
        return ['endpoint'=>$url,'keys'=>['p256dh'=>$public,'auth'=>$auth],'contentEncoding'=>'aes128gcm'];
    }

    public static function remover(PDO $db, string $device): void
    {
        if ($device === '') return;
        $db->prepare('DELETE FROM push_inscricoes WHERE dispositivo=?')->execute([$device]);
    }

    public static function registrar(PDO $db, int $id, array $dados): string
    {
        if (!self::chave() || ($dados['chave'] ?? '') !== self::chave()) {
            throw new InvalidArgumentException('O serviço de envio ainda não está ativo.');
        }
        $tz = $dados['fuso'] ?? '';
        if (!is_string($tz) || !in_array($tz,DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC),true)) {
            throw new InvalidArgumentException('Fuso horário inválido.');
        }
        $sub = self::validar((array)($dados['assinatura'] ?? []));
        $device = hash('sha256',$sub['endpoint']);
        $encoded = json_encode($sub,JSON_THROW_ON_ERROR);
        $existing = $db->prepare('SELECT 1 FROM push_inscricoes WHERE dispositivo=? AND usuario=? AND assinatura=? AND fuso=?');
        $existing->execute([$device,$id,$encoded,$tz]);
        if ($existing->fetchColumn()) return $device;
        $stmt = $db->prepare("INSERT INTO push_inscricoes(dispositivo,usuario,assinatura,fuso,inicio)
            VALUES(?,?,?,?,?) ON CONFLICT(dispositivo) DO UPDATE SET
            assinatura=excluded.assinatura, fuso=excluded.fuso, proximo=0,
            versao=push_inscricoes.versao+1
            WHERE push_inscricoes.usuario=excluded.usuario");
        $stmt->execute([$device,$id,$encoded,$tz,time()]);
        if (!$stmt->rowCount()) throw new InvalidArgumentException('Desative os avisos neste dispositivo e ative novamente.');
        touch(self::DIRTY);
        return $device;
    }

    public static function reagendar(PDO $db,int $id): bool
    {
        if (!is_file(self::READY)) return false;
        $stmt = $db->prepare('UPDATE push_inscricoes SET proximo=0,versao=versao+1 WHERE usuario=?');
        $stmt->execute([$id]);
        return $stmt->rowCount() > 0;
    }

    // Retorna o aviso atual e o instante da próxima verificação, no fuso do dispositivo.
    public static function planejar(array $items, array $row, int $now): array
    {
        $tz = new DateTimeZone($row['fuso']);
        $sent = json_decode($row['enviados'],true,512,JSON_THROW_ON_ERROR);
        $next = 253402300799;
        $keep = $messages = [];
        foreach ($items as $item) {
            if (empty($item['due']) || !empty($item['done'])) continue;
            $date = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i',substr($item['due'],0,16),$tz);
            if (!$date) continue;
            $due = $date->getTimestamp();
            $lead = (int)($item['lead'] ?? 0)*60;
            $repeat = !empty($item['hourly']);
            $key = hash('sha256',$item['id']);
            if ($now < $due) {
                $before = $due-$lead;
                if ($now < $before) {
                    $next = min($next,$before);
                    continue;
                }
                $slot = $before;
                $next = min($next,$due);
                $prefix = 'Em breve';
            } else {
                $slot = $repeat ? $due + intdiv($now-$due,3600)*3600 : $due;
                if ($repeat) $next = min($next,$slot+3600);
                $prefix = $slot === $due ? 'Lembrete' : 'Ainda pendente';
            }
            if (($sent[$key] ?? null) === $slot) {
                $keep[$key] = $slot;
                continue;
            }
            if ($slot < $row['inicio']-60 || $now-$slot > 86400) continue;
            $messages[$key] = ['slot'=>$slot,'ttl'=>$now<$due ? $due-$now : ($repeat ? $slot+3600-$now : 3600),
                'payload'=>['title'=>$prefix . ' · ' . $date->format('d/m H:i'),
                    'body'=>mb_substr($item['title'],0,180),
                    'tag'=>$row['usuario'].'-'.mb_substr($item['id'],0,80)]];
        }
        return [$messages,$keep,$next];
    }
}
