# Oblivion

## Produção

1. Crie um PostgreSQL Neon pelo Marketplace da Vercel. Execute BackEnd/postgres.sql no editor SQL do Neon. O banco começa vazio.
2. No alwaysdata, crie a pasta ~/oblivion fora de www. Envie por SFTP Cadastro.php, routes/ e public/ de BackEnd, incluindo public/.htaccess. Não envie o SQLite.
3. No servidor, crie ~/oblivion/.database-url com a URL PostgreSQL do Neon em uma única linha, sem aspas. Use permissões 600. Se DATABASE_URL estiver definida no ambiente PHP, ela tem prioridade.
4. Em Web > Sites, configure um site PHP 8.4 com a raiz apontando apenas para ~/oblivion/public/. Confira se pdo_pgsql está disponível e teste https://sua-conta.alwaysdata.net/api/health.
5. Na Vercel, selecione FrontEnd/src como Root Directory e Vite como framework. Defina API_ORIGIN com a origem pública do alwaysdata, como https://sua-conta.alwaysdata.net, sem barra final. Publique novamente após mudar essa variável. O React não precisa de credenciais do banco.
6. Confira /api/health pelo domínio da Vercel. Faça cadastro, salve uma nota, saia e entre novamente para verificar o banco. A rota de saúde testa apenas o PHP.

Para previews, use uma API e um banco de teste separados.

## Desenvolvimento local

Use PHP 8.6 e Node.js com npm. No Windows, execute iniciar.cmd na raiz. O script usa a instalação 8.6.0 em Downloads ou procura PHP 8.6 no PATH. Ao atualizar, ajuste PHP_BIN em iniciar.cmd.

Para instalar as dependências e gerar a interface, execute na raiz

    npm.cmd --prefix FrontEnd/src ci
    npm.cmd --prefix FrontEnd/src run build

Repita o build após alterar o React. Para iniciar manualmente com PHP no PATH, use

    php -S 127.0.0.1:8080 -t FrontEnd/src/dist BackEnd/router.php

Abra http://localhost:8080 e confira a API em /api/health. Use Ctrl+C para encerrar.
O servidor embutido é para desenvolvimento local. Somente FrontEnd/src/dist deve ser público.
As rotas PHP ficam em BackEnd/routes/api.php. A rota PUT /api/notas salva as notas da conta no banco.
