package admin

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrSlugEmUso         = errors.New("já existe um jogo com esse endereço")
	ErrCategoriaInvalida = errors.New("categoria não encontrada")
	ErrJogoInexistente   = errors.New("jogo não encontrado")
)

type Categoria struct {
	ID   string `json:"id"`
	Nome string `json:"nome"`
}

type JogoOpcao struct {
	ID            string  `json:"id"`
	Nome          string  `json:"nome"`
	Slug          string  `json:"slug"`
	Categoria     *string `json:"categoria"`
	PrecoCentavos int64   `json:"preco_centavos"`
	Estoque       int     `json:"estoque"`
	Destaque      bool    `json:"destaque"`
	Status        string  `json:"status"`
	AtualizadoEm  string  `json:"atualizado_em"`
}

// JogoCompleto é o jogo como o formulário de edição precisa.
type JogoCompleto struct {
	ID string `json:"id"`
	NovoJogo
}

type Store struct {
	db *pgxpool.Pool
}

func NewStore(db *pgxpool.Pool) *Store {
	return &Store{db: db}
}

func nulo(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// id malformado na URL (ex.: /jogos/abc) é tratado como "não encontrado"
func uuidInvalido(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "22P02"
}

// Registrar grava no log de acessos (LGPD) quem fez o quê.
func Registrar(ctx context.Context, tx pgx.Tx, usuarioID, acao, entidade, id string) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO log_acessos (usuario_id, acao, entidade, entidade_id) VALUES ($1, $2, $3, $4)`,
		usuarioID, acao, entidade, id)
	return err
}

// ------------------------------------------------------------------ listas

func (s *Store) Categorias(ctx context.Context) ([]Categoria, error) {
	rows, err := s.db.Query(ctx, `SELECT id, nome FROM categorias ORDER BY nome`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (Categoria, error) {
		var c Categoria
		return c, r.Scan(&c.ID, &c.Nome)
	})
}

func (s *Store) Jogos(ctx context.Context) ([]JogoOpcao, error) {
	rows, err := s.db.Query(ctx, `
		SELECT j.id, j.nome, j.slug, c.nome, j.preco_centavos, j.estoque, j.destaque, j.status, j.atualizado_em
		FROM jogos j LEFT JOIN categorias c ON c.id = j.categoria_id
		ORDER BY j.atualizado_em DESC`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (JogoOpcao, error) {
		var j JogoOpcao
		var atualizado time.Time
		err := r.Scan(&j.ID, &j.Nome, &j.Slug, &j.Categoria, &j.PrecoCentavos, &j.Estoque,
			&j.Destaque, &j.Status, &atualizado)
		j.AtualizadoEm = atualizado.Format(time.RFC3339)
		return j, err
	})
}

// ------------------------------------------------------------------ jogos

func (s *Store) Jogo(ctx context.Context, id string) (JogoCompleto, error) {
	j := JogoCompleto{ID: id}
	err := s.db.QueryRow(ctx, `
		SELECT nome, slug, coalesce(editora, ''), coalesce(categoria_id::text, ''), coalesce(descricao, ''),
		       jogadores_min, jogadores_max, duracao_minutos, idade_minima, conteudo,
		       preco_centavos, preco_de_centavos, estoque, destaque, status
		FROM jogos WHERE id = $1`, id,
	).Scan(&j.Nome, &j.Slug, &j.Editora, &j.CategoriaID, &j.Descricao,
		&j.JogadoresMin, &j.JogadoresMax, &j.DuracaoMinutos, &j.IdadeMinima, &j.Conteudo,
		&j.PrecoCentavos, &j.PrecoDeCentavos, &j.Estoque, &j.Destaque, &j.Status)
	if errors.Is(err, pgx.ErrNoRows) || uuidInvalido(err) {
		return j, ErrJogoInexistente
	}
	if err != nil {
		return j, err
	}

	err = s.db.QueryRow(ctx, `
		SELECT m.url, m.alt FROM jogo_fotos jf JOIN midias m ON m.id = jf.midia_id
		WHERE jf.jogo_id = $1 AND jf.capa`, id).Scan(&j.CapaURL, &j.CapaAlt)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return j, err
	}
	return j, nil
}

func erroJogo(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch {
		case pgErr.Code == "23505" && pgErr.ConstraintName == "jogos_slug_key":
			return ErrSlugEmUso
		case pgErr.Code == "23503" && pgErr.ConstraintName == "jogos_categoria_id_fkey",
			pgErr.Code == "22P02":
			return ErrCategoriaInvalida
		}
	}
	return err
}

// categoria devolve o id a gravar, criando a categoria nova se for o caso
// (reaproveita uma existente com o mesmo nome, sem diferenciar maiúsculas).
func categoria(ctx context.Context, tx pgx.Tx, j NovoJogo) (*string, error) {
	if j.CategoriaNova == "" {
		return nulo(j.CategoriaID), nil
	}
	var id string
	err := tx.QueryRow(ctx, `
		INSERT INTO categorias (nome) VALUES ($1)
		ON CONFLICT ((lower(nome))) DO UPDATE SET nome = categorias.nome
		RETURNING id`, j.CategoriaNova).Scan(&id)
	return &id, err
}

// gravarCapa troca (ou remove) a foto de capa, apagando a mídia antiga se
// nenhum outro jogo a usa.
func gravarCapa(ctx context.Context, tx pgx.Tx, jogoID, url, alt string) error {
	var midiaID, urlAtual string
	err := tx.QueryRow(ctx, `
		SELECT m.id, m.url FROM jogo_fotos jf JOIN midias m ON m.id = jf.midia_id
		WHERE jf.jogo_id = $1 AND jf.capa`, jogoID).Scan(&midiaID, &urlAtual)
	temCapa := err == nil
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}

	if temCapa && url == urlAtual {
		_, err := tx.Exec(ctx, `UPDATE midias SET alt = $2 WHERE id = $1`, midiaID, alt)
		return err
	}

	if temCapa {
		if _, err := tx.Exec(ctx,
			`DELETE FROM jogo_fotos WHERE jogo_id = $1 AND midia_id = $2`, jogoID, midiaID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			DELETE FROM midias WHERE id = $1
			AND NOT EXISTS (SELECT 1 FROM jogo_fotos WHERE midia_id = $1)`, midiaID); err != nil {
			return err
		}
	}

	if url == "" {
		return nil
	}
	_, err = tx.Exec(ctx, `
		WITH m AS (INSERT INTO midias (url, alt) VALUES ($2, $3) RETURNING id)
		INSERT INTO jogo_fotos (jogo_id, midia_id, ordem, capa) SELECT $1, m.id, 0, true FROM m`,
		jogoID, url, alt)
	return err
}

// CriarJogo grava o jogo e a foto de capa numa única transação.
func (s *Store) CriarJogo(ctx context.Context, usuarioID string, j NovoJogo) (string, error) {
	var id string
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		catID, err := categoria(ctx, tx, j)
		if err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `
			INSERT INTO jogos (slug, nome, editora, categoria_id, descricao, jogadores_min, jogadores_max,
			                   duracao_minutos, idade_minima, conteudo, preco_centavos, preco_de_centavos,
			                   estoque, destaque, status, criado_por)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
			RETURNING id`,
			j.Slug, j.Nome, nulo(j.Editora), catID, nulo(j.Descricao), j.JogadoresMin, j.JogadoresMax,
			j.DuracaoMinutos, j.IdadeMinima, j.Conteudo, j.PrecoCentavos, j.PrecoDeCentavos,
			j.Estoque, j.Destaque, j.Status, usuarioID,
		).Scan(&id)
		if err != nil {
			return err
		}
		if err := gravarCapa(ctx, tx, id, j.CapaURL, j.CapaAlt); err != nil {
			return err
		}
		return Registrar(ctx, tx, usuarioID, "criar", "jogo", id)
	})
	return id, erroJogo(err)
}

func (s *Store) AtualizarJogo(ctx context.Context, usuarioID, id string, j NovoJogo) error {
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		catID, err := categoria(ctx, tx, j)
		if err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `
			UPDATE jogos SET slug = $2, nome = $3, editora = $4, categoria_id = $5, descricao = $6,
			       jogadores_min = $7, jogadores_max = $8, duracao_minutos = $9, idade_minima = $10,
			       conteudo = $11, preco_centavos = $12, preco_de_centavos = $13, estoque = $14,
			       destaque = $15, status = $16
			WHERE id = $1`,
			id, j.Slug, j.Nome, nulo(j.Editora), catID, nulo(j.Descricao), j.JogadoresMin, j.JogadoresMax,
			j.DuracaoMinutos, j.IdadeMinima, j.Conteudo, j.PrecoCentavos, j.PrecoDeCentavos, j.Estoque,
			j.Destaque, j.Status)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrJogoInexistente
		}
		if err := gravarCapa(ctx, tx, id, j.CapaURL, j.CapaAlt); err != nil {
			return err
		}
		return Registrar(ctx, tx, usuarioID, "editar", "jogo", id)
	})
	if uuidInvalido(err) {
		// pode ser o id do jogo ou o da categoria; confere qual
		if _, e := s.Jogo(ctx, id); errors.Is(e, ErrJogoInexistente) {
			return ErrJogoInexistente
		}
	}
	return erroJogo(err)
}
