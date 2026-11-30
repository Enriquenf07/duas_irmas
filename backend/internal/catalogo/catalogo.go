// Package catalogo faz as consultas públicas do site: jogos publicados e
// dados de contato da loja.
package catalogo

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrNaoEncontrado = errors.New("jogo não encontrado")

type JogoResumo struct {
	Slug            string  `json:"slug"`
	Nome            string  `json:"nome"`
	Editora         *string `json:"editora"`
	Categoria       *string `json:"categoria"`
	CapaURL         *string `json:"capa_url"`
	CapaAlt         *string `json:"capa_alt"`
	JogadoresMin    *int    `json:"jogadores_min"`
	JogadoresMax    *int    `json:"jogadores_max"`
	DuracaoMinutos  *int    `json:"duracao_minutos"`
	IdadeMinima     *int    `json:"idade_minima"`
	PrecoCentavos   int64   `json:"preco_centavos"`
	PrecoDeCentavos *int64  `json:"preco_de_centavos"`
	Estoque         int     `json:"estoque"`
	Destaque        bool    `json:"destaque"`
}

type JogoDetalhe struct {
	JogoResumo
	Descricao *string  `json:"descricao"`
	Conteudo  []string `json:"conteudo"`
}

type Contato struct {
	Whatsapp     *string `json:"whatsapp"`
	EmailContato *string `json:"email_contato"`
	Instagram    *string `json:"instagram"`
}

type Store struct {
	db *pgxpool.Pool
}

func NewStore(db *pgxpool.Pool) *Store {
	return &Store{db: db}
}

const colunasResumo = `
	j.slug, j.nome, j.editora, c.nome, m.url, m.alt, j.jogadores_min, j.jogadores_max,
	j.duracao_minutos, j.idade_minima, j.preco_centavos, j.preco_de_centavos, j.estoque, j.destaque`

const fromJogos = `
	FROM jogos j
	LEFT JOIN categorias c  ON c.id = j.categoria_id
	LEFT JOIN jogo_fotos jf ON jf.jogo_id = j.id AND jf.capa
	LEFT JOIN midias m      ON m.id = jf.midia_id`

func scanResumo(r pgx.Row, j *JogoResumo, extra ...any) error {
	return r.Scan(append([]any{&j.Slug, &j.Nome, &j.Editora, &j.Categoria, &j.CapaURL, &j.CapaAlt,
		&j.JogadoresMin, &j.JogadoresMax, &j.DuracaoMinutos, &j.IdadeMinima, &j.PrecoCentavos,
		&j.PrecoDeCentavos, &j.Estoque, &j.Destaque}, extra...)...)
}

// ListarPublicados devolve os jogos publicados: destaques primeiro, depois os
// que têm estoque, depois por nome. Com soDestaques, só os marcados como destaque.
func (s *Store) ListarPublicados(ctx context.Context, limite int, soDestaques bool) ([]JogoResumo, error) {
	rows, err := s.db.Query(ctx, `SELECT `+colunasResumo+fromJogos+`
		WHERE j.status = 'publicado' AND (NOT $2 OR j.destaque)
		ORDER BY j.destaque DESC, (j.estoque > 0) DESC, j.nome
		LIMIT $1`, limite, soDestaques)
	if err != nil {
		return nil, err
	}
	jogos, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (JogoResumo, error) {
		var j JogoResumo
		return j, scanResumo(r, &j)
	})
	if jogos == nil {
		jogos = []JogoResumo{}
	}
	return jogos, err
}

// Jogo devolve um jogo publicado pelo endereço (slug).
func (s *Store) Jogo(ctx context.Context, slug string) (JogoDetalhe, error) {
	j := JogoDetalhe{Conteudo: []string{}}
	err := scanResumo(s.db.QueryRow(ctx, `SELECT `+colunasResumo+`, j.descricao, j.conteudo`+fromJogos+`
		WHERE j.slug = $1 AND j.status = 'publicado'`, slug), &j.JogoResumo, &j.Descricao, &j.Conteudo)
	if errors.Is(err, pgx.ErrNoRows) {
		return j, ErrNaoEncontrado
	}
	return j, err
}

// Contato devolve só os dados públicos da tabela configuracoes.
func (s *Store) Contato(ctx context.Context) (Contato, error) {
	var c Contato
	err := s.db.QueryRow(ctx,
		`SELECT whatsapp, email_contato, instagram FROM configuracoes LIMIT 1`,
	).Scan(&c.Whatsapp, &c.EmailContato, &c.Instagram)
	if errors.Is(err, pgx.ErrNoRows) {
		return Contato{}, nil
	}
	return c, err
}
