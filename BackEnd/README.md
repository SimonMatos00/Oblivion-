# Oblivion

Use PHP 8.6 e Node.js com npm. No Windows, execute iniciar.cmd na raiz. O script usa a instalação 8.6.0 em Downloads ou procura PHP 8.6 no PATH. Ao atualizar, ajuste PHP_BIN em iniciar.cmd.

Para instalar as dependências e gerar a interface, execute na raiz

    npm.cmd --prefix FrontEnd/src ci
    npm.cmd --prefix FrontEnd/src run build

Repita o build após alterar o React. Para iniciar manualmente com PHP no PATH, use

    php -S 127.0.0.1:8080 -t FrontEnd/src/dist BackEnd/router.php

Abra http://localhost:8080 e confira a API em /api/health. Use Ctrl+C para encerrar.
O servidor embutido é para desenvolvimento local. Somente FrontEnd/src/dist deve ser público.
As rotas PHP ficam em BackEnd/routes/api.php. As notas e os lembretes continuam no localStorage do navegador, sem sincronização.
