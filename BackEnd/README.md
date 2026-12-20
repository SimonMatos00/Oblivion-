# Oblivion

## Atualizar uma instalação existente para capas, armazenamento e login persistente

1. No Neon de produção, execute BackEnd/postgres.sql completo. As instruções adicionam as colunas ausentes, criam a tabela dispositivos e preservam as contas existentes.
2. Envie BackEnd/Cadastro.php para ~/oblivion/ e BackEnd/routes/api.php para ~/oblivion/routes/ no alwaysdata. Use os arquivos atuais do projeto.
3. Publique o frontend atualizado na Vercel. Teste a troca de capa, o acesso após novo login e a restauração da imagem padrão. Use apenas uma conta descartável para testar a exclusão.

No PWA, marque “Lembrar de mim” ao entrar. Feche e reabra o app com internet para testar. O cookie vale por 30 dias a partir do login. Sair revoga o acesso lembrado neste dispositivo. Trocar a senha revoga todos os acessos persistentes e mantém a sessão atual como temporária.

A cota em Cadastro::LIMITE é de 32.000.000 bytes por conta. A soma inclui o JSON das notas e lembretes e o texto das imagens codificadas em base64. Para 25 contas, o máximo previsto é 800 MB de conteúdo. A cota não mede o tamanho físico de índices, backups ou tabelas e não limita a quantidade de cadastros.

O app envia a lista de notas inteira a cada edição. Confira post_max_size e os limites de requisição do provedor para contas grandes. A exclusão remove a linha da conta ativa. Backups seguem a retenção do provedor.

## Produção

1. Crie um PostgreSQL Neon pelo Marketplace da Vercel. Execute BackEnd/postgres.sql no editor SQL do Neon. O banco começa vazio.
2. No alwaysdata, crie a pasta ~/oblivion fora de www. Envie por SFTP Cadastro.php, routes/ e public/ de BackEnd, incluindo public/.htaccess. Não envie o SQLite.
3. No servidor, crie ~/oblivion/.database-url com a URL PostgreSQL do Neon em uma única linha, sem aspas. Use permissões 600. Se DATABASE_URL estiver definida no ambiente PHP, ela tem prioridade.
4. Em Web > Sites, configure um site PHP 8.4 com a raiz apontando apenas para ~/oblivion/public/. Confira se pdo_pgsql está disponível e teste https://sua-conta.alwaysdata.net/api/health.
5. Na Vercel, selecione FrontEnd/src como Root Directory e Vite como framework. Confira o domínio de destino em FrontEnd/src/vercel.json. O React não precisa de credenciais do banco.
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
