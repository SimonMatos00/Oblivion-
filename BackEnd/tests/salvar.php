<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit(1);
require dirname(__DIR__).'/Cadastro.php';
require dirname(__DIR__).'/conexao.php';

function resposta(array $dados, int $status): never {
    throw new DomainException($dados['error'], $status);
}
function conferir(bool $ok, string $nome): void {
    if (!$ok) throw new RuntimeException($nome);
}

$pg = in_array('--postgres', $argv, true);
if ($pg) {
    $db = new PDO('pgsql:host=127.0.0.1;port=55479;dbname=postgres','oblivion_test',null,opcoesPostgres());
    $db->exec('CREATE TEMP TABLE usuarios (id INTEGER PRIMARY KEY, notas TEXT, versao INTEGER, foto TEXT,
        geral TEXT, notas_capa TEXT, lembretes TEXT)');
    $db->exec('CREATE TEMP TABLE push_inscricoes (usuario INTEGER, proximo BIGINT, versao INTEGER CHECK(versao<3))');
} else {
    $db = new PDO('sqlite::memory:');
}
$cadastro = new Cadastro($db);
if ($pg) {
    $db->exec("INSERT INTO usuarios(id,notas,versao) VALUES (1,'[]',0)");
} else {
    $db->exec("INSERT INTO usuarios(id,email,senha) VALUES(1,'test@example.org','test')");
}
$item = ['id'=>'abc','title'=>"Reunião d'água",'body'=>'Teste','due'=>'2030-04-02T14:30','lead'=>15];
$dados = ['versao'=>0,'notas'=>[$item]];
conferir(!$cadastro->salvar(1,$dados,true),'sem inscrição');
if ($pg) $db->exec('INSERT INTO push_inscricoes VALUES (1,200,0),(1,250,0),(2,300,0)');
try {
    $cadastro->salvar(1,$dados,true);
    throw new RuntimeException('versão antiga aceita');
} catch (DomainException $e) {
    conferir($e->getCode()===409,'conflito');
}
$acao = ['item'=>$item['id'],'due'=>$item['due']];
try {
    $cadastro->concluir(1,['due'=>'2030-04-02T15:30']+$acao,true);
    throw new RuntimeException('aviso desatualizado aceito');
} catch (DomainException $e) {
    conferir($e->getCode()===409,'horário alterado');
}
conferir($cadastro->concluir(1,$acao,true)===$pg,'conclusão pela notificação');
conferir(!$cadastro->concluir(1,$acao,true),'conclusão repetida');
conferir(json_decode($db->query('SELECT notas FROM usuarios WHERE id=1')->fetchColumn(),true)[0]['done']===true,'conclusão persistida');
$dados=['versao'=>2,'notas'=>[]];
conferir($cadastro->salvar(1,$dados,true)===$pg,'exclusão');
if ($pg) {
    conferir((int)$db->query('SELECT count(*) FROM push_inscricoes WHERE usuario=1 AND versao=2 AND proximo=0')->fetchColumn()===2,'dois dispositivos');
    conferir((int)$db->query('SELECT proximo FROM push_inscricoes WHERE usuario=2')->fetchColumn()===300,'outra conta');
    try {
        $cadastro->salvar(1,['versao'=>3,'notas'=>[$item]],true);
        throw new RuntimeException('restrição da fila ignorada');
    } catch (PDOException $e) {
        conferir($e->getCode()==='23514','erro original preservado');
    }
    conferir((int)$db->query('SELECT count(*) FROM pg_prepared_statements')->fetchColumn()===0,'consultas nomeadas');
}
conferir((int)$db->query("SELECT count(*) FROM usuarios WHERE versao=3 AND notas='[]'")->fetchColumn()===1,'estado final');
echo $db->getAttribute(PDO::ATTR_DRIVER_NAME)." OK\n";
