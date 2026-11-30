-- Duas Irmãs Jogos - modelo inicial da loja
-- Convenções:
--   * Dinheiro em centavos (BIGINT).
--   * Campos de "status"/"tipo" com valores fixos usam TEXT + CHECK
--     (mais fácil de evoluir que ENUM do Postgres).
--   * criado_em / atualizado_em em todas as tabelas principais;
--     atualizado_em é mantido pelo trigger set_atualizado_em().
--
-- Pedidos ficam em 0006_pedidos.sql (dependem de `clientes`, criada em 0004).

-- ----------------------------------------------------------------
-- Utilitário: atualiza atualizado_em em todo UPDATE
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_atualizado_em() RETURNS trigger AS $$
BEGIN
    NEW.atualizado_em = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;


-- ================================================================
-- EQUIPE (usuários do painel)
-- ================================================================

CREATE TABLE usuarios (
    id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    nome              text        NOT NULL,
    email             text        NOT NULL,
    senha_hash        text        NOT NULL,
    reset_token       text,       -- guardar o HASH do token, nunca o token puro
    reset_expira_em   timestamptz,
    tentativas_login  integer     NOT NULL DEFAULT 0 CHECK (tentativas_login >= 0),
    criado_em         timestamptz NOT NULL DEFAULT now(),
    atualizado_em     timestamptz NOT NULL DEFAULT now()
);
-- e-mail único sem diferenciar maiúsculas/minúsculas
CREATE UNIQUE INDEX usuarios_email_uk ON usuarios (lower(email));
CREATE UNIQUE INDEX usuarios_reset_token_uk ON usuarios (reset_token) WHERE reset_token IS NOT NULL;
CREATE TRIGGER usuarios_atualizado_em BEFORE UPDATE ON usuarios
    FOR EACH ROW EXECUTE FUNCTION set_atualizado_em();


-- ================================================================
-- CATÁLOGO DE JOGOS
-- ================================================================

CREATE TABLE categorias (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    nome       text        NOT NULL,
    criado_em  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX categorias_nome_uk ON categorias (lower(nome));


CREATE TABLE jogos (
    id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    slug               text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    nome               text        NOT NULL CHECK (btrim(nome) <> ''),
    editora            text,
    categoria_id       uuid        REFERENCES categorias (id) ON DELETE RESTRICT,
    descricao          text,
    jogadores_min      integer     CHECK (jogadores_min >= 1),
    jogadores_max      integer     CHECK (jogadores_max >= 1),
    duracao_minutos    integer     CHECK (duracao_minutos > 0),
    idade_minima       integer     CHECK (idade_minima BETWEEN 0 AND 99),
    -- "O que vem na caixa": um item por posição
    conteudo           jsonb       NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(conteudo) = 'array'),
    preco_centavos     bigint      NOT NULL CHECK (preco_centavos > 0),
    -- preço "de" riscado nas promoções (opcional)
    preco_de_centavos  bigint,
    estoque            integer     NOT NULL DEFAULT 0 CHECK (estoque >= 0),
    destaque           boolean     NOT NULL DEFAULT false,
    status             text        NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'publicado')),
    criado_por         uuid        REFERENCES usuarios (id) ON DELETE SET NULL,
    criado_em          timestamptz NOT NULL DEFAULT now(),
    atualizado_em      timestamptz NOT NULL DEFAULT now(),

    CHECK (jogadores_max IS NULL OR jogadores_min IS NULL OR jogadores_max >= jogadores_min),
    CHECK (preco_de_centavos IS NULL OR preco_de_centavos > preco_centavos)
);
CREATE INDEX jogos_categoria_idx ON jogos (categoria_id);
CREATE INDEX jogos_status_idx    ON jogos (status);
CREATE TRIGGER jogos_atualizado_em BEFORE UPDATE ON jogos
    FOR EACH ROW EXECUTE FUNCTION set_atualizado_em();


CREATE TABLE midias (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    url        text        NOT NULL,
    alt        text        NOT NULL DEFAULT '',
    criado_em  timestamptz NOT NULL DEFAULT now()
);


CREATE TABLE jogo_fotos (
    jogo_id   uuid    NOT NULL REFERENCES jogos (id)  ON DELETE CASCADE,
    midia_id  uuid    NOT NULL REFERENCES midias (id) ON DELETE CASCADE,
    ordem     integer NOT NULL DEFAULT 0,
    capa      boolean NOT NULL DEFAULT false,
    PRIMARY KEY (jogo_id, midia_id)
);
CREATE INDEX jogo_fotos_midia_idx ON jogo_fotos (midia_id);
-- no máximo uma capa por jogo
CREATE UNIQUE INDEX jogo_fotos_capa_uk ON jogo_fotos (jogo_id) WHERE capa;


-- ================================================================
-- ADMINISTRAÇÃO E CONTEÚDO
-- ================================================================

CREATE TABLE log_acessos (
    id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    -- RESTRICT: o histórico da LGPD não pode sumir ao apagar um usuário
    usuario_id   uuid        NOT NULL REFERENCES usuarios (id) ON DELETE RESTRICT,
    acao         text        NOT NULL,
    entidade     text        NOT NULL,
    entidade_id  uuid,
    criado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX log_acessos_usuario_idx  ON log_acessos (usuario_id, criado_em DESC);
CREATE INDEX log_acessos_entidade_idx ON log_acessos (entidade, entidade_id);


-- Registro único: a PK é sempre TRUE, então só cabe uma linha.
CREATE TABLE configuracoes (
    id                     boolean     PRIMARY KEY DEFAULT true CHECK (id),
    whatsapp               text,
    email_contato          text,
    instagram              text,
    textos_institucionais  jsonb       NOT NULL DEFAULT '{}',
    atualizado_em          timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER configuracoes_atualizado_em BEFORE UPDATE ON configuracoes
    FOR EACH ROW EXECUTE FUNCTION set_atualizado_em();

INSERT INTO configuracoes DEFAULT VALUES;
