<?php
declare(strict_types=1);

define('OBLIVION_PRODUCTION', true);
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
require dirname(__DIR__) . '/routes/api.php';
