<?php
declare(strict_types=1);

function opcoesPostgres(): array
{
    // Parâmetros separados do SQL, sem comandos preparados nomeados no pool do Neon.
    $semNomes = PHP_VERSION_ID >= 80400
        ? Pdo\Pgsql::ATTR_DISABLE_PREPARES
        : PDO::PGSQL_ATTR_DISABLE_PREPARES;
    return [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, $semNomes => true];
}

function conectar(bool $producao): PDO
{
    if (!$producao) return new PDO('sqlite:' . (getenv('OBLIVION_DB') ?: __DIR__ . '/oblivion.sqlite'));
    $url = parse_url(getenv('DATABASE_URL') ?: trim((string) @file_get_contents(__DIR__ . '/.database-url')));
    if (!in_array($url['scheme'] ?? '', ['postgres', 'postgresql'], true)
        || !isset($url['host'], $url['path'], $url['user'], $url['pass'])) {
        throw new RuntimeException('DATABASE_URL inválida');
    }
    $dsn = sprintf('pgsql:host=%s;port=%d;dbname=%s;sslmode=verify-full;sslrootcert=/etc/ssl/certs/ca-certificates.crt',
        $url['host'], $url['port'] ?? 5432, ltrim($url['path'], '/'));
    return new PDO($dsn, rawurldecode($url['user']), rawurldecode($url['pass']), opcoesPostgres());
}
