@echo off
setlocal
cd /d "%~dp0"
set "PHP_BIN=%USERPROFILE%\Downloads\php-8.6.0-nts-Win32-vs18-x64\php.exe"
if not exist "%PHP_BIN%" set "PHP_BIN=php"
"%PHP_BIN%" -r "exit(PHP_MAJOR_VERSION === 8 && PHP_MINOR_VERSION === 6 ? 0 : 1);"
if errorlevel 1 (
  echo PHP 8.6 necessario. Confira o PATH ou PHP_BIN em iniciar.cmd.
  exit /b 1
)
if not exist "FrontEnd\src\dist\index.html" (
  call npm.cmd --prefix FrontEnd/src run build
  if errorlevel 1 exit /b 1
)
"%PHP_BIN%" -d extension=pdo_sqlite -S 127.0.0.1:8080 -t FrontEnd/src/dist BackEnd/router.php
