<?php
declare(strict_types=1);

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if ($path === '/api' || str_starts_with((string) $path, '/api/')) {
    require __DIR__ . '/routes/api.php';
    return true;
}

if ($path === '/manifest.webmanifest') {
    header('Content-Type: application/manifest+json');
    readfile($_SERVER['DOCUMENT_ROOT'] . '/manifest.webmanifest');
    return true;
}

// O servidor embutido entrega os arquivos p?blicos do build do React.
return false;
