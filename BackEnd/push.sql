CREATE TABLE IF NOT EXISTS push_inscricoes (
    dispositivo TEXT PRIMARY KEY,
    usuario INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    assinatura TEXT NOT NULL,
    fuso TEXT NOT NULL,
    inicio BIGINT NOT NULL,
    proximo BIGINT NOT NULL DEFAULT 0,
    enviados TEXT NOT NULL DEFAULT '{}',
    versao INTEGER NOT NULL DEFAULT 0
);
