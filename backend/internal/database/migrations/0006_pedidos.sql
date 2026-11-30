-- Pedidos da loja.
--
-- Fluxo: o cliente (logado) fecha o carrinho → o pedido nasce como
-- "aguardando_pagamento" e o estoque já é baixado (reservado). A equipe combina
-- pagamento e entrega (WhatsApp/Pix) e avança o status no painel. Cancelar um
-- pedido devolve os itens ao estoque.
--
-- Os itens guardam nome e preço do momento da compra: se o jogo mudar de preço
-- depois, o pedido continua mostrando o que o cliente pagou.

CREATE TABLE pedidos (
    id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    codigo             text        NOT NULL UNIQUE,  -- mostrado ao cliente, ex.: DI-7K3F9Q
    cliente_id         uuid        NOT NULL REFERENCES clientes (id) ON DELETE RESTRICT,
    nome               text        NOT NULL,
    email              text        NOT NULL,
    telefone           text        NOT NULL CHECK (telefone ~ '^[0-9]{10,11}$'),  -- só dígitos, com DDD
    entrega            text        NOT NULL CHECK (entrega IN ('retirada', 'envio')),
    cep                text        CHECK (cep ~ '^[0-9]{8}$'),
    logradouro         text,
    numero             text,
    complemento        text,
    bairro             text,
    cidade             text,
    uf                 text        CHECK (uf ~ '^[A-Z]{2}$'),
    observacoes        text,
    subtotal_centavos  bigint      NOT NULL CHECK (subtotal_centavos >= 0),
    -- NULL = frete ainda a combinar (a equipe informa no painel)
    frete_centavos     bigint      CHECK (frete_centavos >= 0),
    status             text        NOT NULL DEFAULT 'aguardando_pagamento'
                                   CHECK (status IN ('aguardando_pagamento', 'pago', 'enviado', 'entregue', 'cancelado')),
    idempotency_key    text        UNIQUE,  -- evita pedido duplicado num clique duplo
    criado_em          timestamptz NOT NULL DEFAULT now(),
    atualizado_em      timestamptz NOT NULL DEFAULT now(),

    -- envio exige endereço completo
    CHECK (entrega = 'retirada' OR (cep IS NOT NULL AND logradouro IS NOT NULL AND numero IS NOT NULL
                                    AND bairro IS NOT NULL AND cidade IS NOT NULL AND uf IS NOT NULL))
);
CREATE INDEX pedidos_cliente_idx ON pedidos (cliente_id, criado_em DESC);
CREATE INDEX pedidos_status_idx  ON pedidos (status, criado_em DESC);
CREATE TRIGGER pedidos_atualizado_em BEFORE UPDATE ON pedidos
    FOR EACH ROW EXECUTE FUNCTION set_atualizado_em();


CREATE TABLE pedido_itens (
    pedido_id            uuid    NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
    jogo_id              uuid    NOT NULL REFERENCES jogos (id)   ON DELETE RESTRICT,
    nome                 text    NOT NULL,
    preco_unit_centavos  bigint  NOT NULL CHECK (preco_unit_centavos >= 0),
    quantidade           integer NOT NULL CHECK (quantidade > 0),
    PRIMARY KEY (pedido_id, jogo_id)
);
CREATE INDEX pedido_itens_jogo_idx ON pedido_itens (jogo_id);
