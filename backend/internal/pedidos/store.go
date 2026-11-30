package pedidos

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"duas-irmas/backend/internal/admin"
)

var (
	ErrPedidoInexistente = errors.New("pedido não encontrado")
	ErrReabrirCancelado  = errors.New("um pedido cancelado não pode ser reaberto")
)

// Indisponivel descreve um item do carrinho que não pôde ser atendido.
type Indisponivel struct {
	Slug       string `json:"slug"`
	Nome       string `json:"nome"`
	Disponivel int    `json:"disponivel"` // 0 = esgotado ou fora do catálogo
}

// ErrEstoque: algum item não tem estoque suficiente (ou saiu do catálogo).
type ErrEstoque struct{ Itens []Indisponivel }

func (e ErrEstoque) Error() string { return fmt.Sprintf("%d itens indisponíveis", len(e.Itens)) }

type Item struct {
	Slug              string  `json:"slug"`
	Nome              string  `json:"nome"`
	CapaURL           *string `json:"capa_url"`
	PrecoUnitCentavos int64   `json:"preco_unit_centavos"`
	Quantidade        int     `json:"quantidade"`
}

type Pedido struct {
	ID               string  `json:"id"`
	Codigo           string  `json:"codigo"`
	Status           string  `json:"status"`
	Nome             string  `json:"nome"`
	Email            string  `json:"email"`
	Telefone         string  `json:"telefone"`
	Entrega          string  `json:"entrega"`
	Cep              *string `json:"cep"`
	Logradouro       *string `json:"logradouro"`
	Numero           *string `json:"numero"`
	Complemento      *string `json:"complemento"`
	Bairro           *string `json:"bairro"`
	Cidade           *string `json:"cidade"`
	UF               *string `json:"uf"`
	Observacoes      *string `json:"observacoes"`
	SubtotalCentavos int64   `json:"subtotal_centavos"`
	FreteCentavos    *int64  `json:"frete_centavos"` // nil = a combinar
	TotalCentavos    int64   `json:"total_centavos"`
	CriadoEm         string  `json:"criado_em"`
	Itens            []Item  `json:"itens"`
}

// Resumo é a linha da lista de pedidos do painel.
type Resumo struct {
	ID            string `json:"id"`
	Codigo        string `json:"codigo"`
	Status        string `json:"status"`
	Nome          string `json:"nome"`
	Entrega       string `json:"entrega"`
	Unidades      int    `json:"unidades"`
	TotalCentavos int64  `json:"total_centavos"`
	FreteDefinido bool   `json:"frete_definido"`
	CriadoEm      string `json:"criado_em"`
}

type Cliente struct {
	ID    string
	Email string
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

func uuidInvalido(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "22P02"
}

// sem 0/O, 1/I/L: fácil de ditar por telefone
const alfabetoCodigo = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

func novoCodigo() (string, error) {
	b := make([]byte, 6)
	for i := range b {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(alfabetoCodigo))))
		if err != nil {
			return "", err
		}
		b[i] = alfabetoCodigo[n.Int64()]
	}
	return "DI-" + string(b), nil
}

// ------------------------------------------------------------------ cliente

// Criar grava o pedido e baixa o estoque numa única transação. Os preços vêm
// sempre do banco, nunca do navegador. Devolve (pedido, true) quando a mesma
// idempotency_key já tinha gerado um pedido (clique duplo, reenvio).
func (s *Store) Criar(ctx context.Context, c Cliente, n NovoPedido) (Pedido, bool, error) {
	if n.IdempotencyKey != "" {
		if p, err := s.porChave(ctx, c.ID, n.IdempotencyKey); err == nil {
			return p, true, nil
		} else if !errors.Is(err, ErrPedidoInexistente) {
			return Pedido{}, false, err
		}
	}

	var id string
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		slugs := make([]string, len(n.Itens))
		for i, it := range n.Itens {
			slugs[i] = it.Slug
		}
		// trava as linhas em ordem fixa (por id) para dois pedidos simultâneos não se travarem
		rows, err := tx.Query(ctx, `
			SELECT id, slug, nome, preco_centavos, estoque, status = 'publicado'
			FROM jogos WHERE slug = ANY($1) ORDER BY id FOR UPDATE`, slugs)
		if err != nil {
			return err
		}
		type linha struct {
			id, nome  string
			preco     int64
			estoque   int
			publicado bool
		}
		jogos := map[string]linha{}
		for rows.Next() {
			var l linha
			var slug string
			if err := rows.Scan(&l.id, &slug, &l.nome, &l.preco, &l.estoque, &l.publicado); err != nil {
				rows.Close()
				return err
			}
			jogos[slug] = l
		}
		if err := rows.Err(); err != nil {
			return err
		}

		var faltando []Indisponivel
		var subtotal int64
		for _, it := range n.Itens {
			l, ok := jogos[it.Slug]
			switch {
			case !ok || !l.publicado:
				nome := it.Slug
				if ok {
					nome = l.nome
				}
				faltando = append(faltando, Indisponivel{Slug: it.Slug, Nome: nome})
			case l.estoque < it.Quantidade:
				faltando = append(faltando, Indisponivel{Slug: it.Slug, Nome: l.nome, Disponivel: l.estoque})
			default:
				subtotal += l.preco * int64(it.Quantidade)
			}
		}
		if len(faltando) > 0 {
			return ErrEstoque{Itens: faltando}
		}

		var frete *int64
		if n.Entrega == "retirada" {
			zero := int64(0)
			frete = &zero
		}

		var codigo string
		for tentativa := 0; ; tentativa++ {
			if codigo, err = novoCodigo(); err != nil {
				return err
			}
			var existe bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pedidos WHERE codigo = $1)`, codigo).Scan(&existe); err != nil {
				return err
			}
			if !existe {
				break
			}
			if tentativa > 5 {
				return errors.New("não foi possível gerar um código de pedido único")
			}
		}

		err = tx.QueryRow(ctx, `
			INSERT INTO pedidos (codigo, cliente_id, nome, email, telefone, entrega, cep, logradouro, numero,
			                     complemento, bairro, cidade, uf, observacoes, subtotal_centavos,
			                     frete_centavos, idempotency_key)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
			RETURNING id`,
			codigo, c.ID, n.Nome, c.Email, n.Telefone, n.Entrega, nulo(n.Cep), nulo(n.Logradouro),
			nulo(n.Numero), nulo(n.Complemento), nulo(n.Bairro), nulo(n.Cidade), nulo(n.UF),
			nulo(n.Observacoes), subtotal, frete, nulo(n.IdempotencyKey),
		).Scan(&id)
		if err != nil {
			return err
		}

		for _, it := range n.Itens {
			l := jogos[it.Slug]
			if _, err := tx.Exec(ctx, `
				INSERT INTO pedido_itens (pedido_id, jogo_id, nome, preco_unit_centavos, quantidade)
				VALUES ($1, $2, $3, $4, $5)`, id, l.id, l.nome, l.preco, it.Quantidade); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx,
				`UPDATE jogos SET estoque = estoque - $2 WHERE id = $1`, l.id, it.Quantidade); err != nil {
				return err
			}
		}
		return nil
	})

	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == "pedidos_idempotency_key_key" {
		// dois envios simultâneos com a mesma chave: o outro venceu
		p, e := s.porChave(ctx, c.ID, n.IdempotencyKey)
		return p, true, e
	}
	if err != nil {
		return Pedido{}, false, err
	}
	p, err := s.buscar(ctx, `p.id = $1`, id)
	return p, false, err
}

func (s *Store) porChave(ctx context.Context, clienteID, chave string) (Pedido, error) {
	return s.buscar(ctx, `p.idempotency_key = $1 AND p.cliente_id = $2`, chave, clienteID)
}

// DoCliente lista os pedidos do cliente, do mais recente para o mais antigo.
func (s *Store) DoCliente(ctx context.Context, clienteID string) ([]Pedido, error) {
	return s.listar(ctx, `p.cliente_id = $1`, clienteID)
}

// ------------------------------------------------------------------ consultas

const colunasPedido = `
	p.id, p.codigo, p.status, p.nome, p.email, p.telefone, p.entrega, p.cep, p.logradouro, p.numero,
	p.complemento, p.bairro, p.cidade, p.uf, p.observacoes, p.subtotal_centavos, p.frete_centavos, p.criado_em`

func scanPedido(r pgx.Row) (Pedido, error) {
	var p Pedido
	var criado time.Time
	err := r.Scan(&p.ID, &p.Codigo, &p.Status, &p.Nome, &p.Email, &p.Telefone, &p.Entrega, &p.Cep,
		&p.Logradouro, &p.Numero, &p.Complemento, &p.Bairro, &p.Cidade, &p.UF, &p.Observacoes,
		&p.SubtotalCentavos, &p.FreteCentavos, &criado)
	p.CriadoEm = criado.Format(time.RFC3339)
	p.TotalCentavos = p.SubtotalCentavos
	if p.FreteCentavos != nil {
		p.TotalCentavos += *p.FreteCentavos
	}
	p.Itens = []Item{}
	return p, err
}

func (s *Store) buscar(ctx context.Context, where string, args ...any) (Pedido, error) {
	ps, err := s.listar(ctx, where, args...)
	if err != nil {
		return Pedido{}, err
	}
	if len(ps) == 0 {
		return Pedido{}, ErrPedidoInexistente
	}
	return ps[0], nil
}

// listar carrega os pedidos e, numa segunda consulta, os itens de todos eles.
func (s *Store) listar(ctx context.Context, where string, args ...any) ([]Pedido, error) {
	rows, err := s.db.Query(ctx, `SELECT `+colunasPedido+` FROM pedidos p WHERE `+where+`
		ORDER BY p.criado_em DESC LIMIT 200`, args...)
	if uuidInvalido(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	pedidos, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Pedido, error) { return scanPedido(r) })
	if err != nil || len(pedidos) == 0 {
		return pedidos, err
	}

	ids := make([]string, len(pedidos))
	pos := map[string]int{}
	for i, p := range pedidos {
		ids[i] = p.ID
		pos[p.ID] = i
	}
	rows, err = s.db.Query(ctx, `
		SELECT i.pedido_id, j.slug, i.nome, m.url, i.preco_unit_centavos, i.quantidade
		FROM pedido_itens i
		JOIN jogos j            ON j.id = i.jogo_id
		LEFT JOIN jogo_fotos jf ON jf.jogo_id = j.id AND jf.capa
		LEFT JOIN midias m      ON m.id = jf.midia_id
		WHERE i.pedido_id = ANY($1)
		ORDER BY i.nome`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var pid string
		var it Item
		if err := rows.Scan(&pid, &it.Slug, &it.Nome, &it.CapaURL, &it.PrecoUnitCentavos, &it.Quantidade); err != nil {
			return nil, err
		}
		pedidos[pos[pid]].Itens = append(pedidos[pos[pid]].Itens, it)
	}
	return pedidos, rows.Err()
}

// ------------------------------------------------------------------ painel

// Listar devolve os pedidos para o painel (status vazio = todos).
func (s *Store) Listar(ctx context.Context, status string) ([]Resumo, error) {
	rows, err := s.db.Query(ctx, `
		SELECT p.id, p.codigo, p.status, p.nome, p.entrega,
		       (SELECT coalesce(sum(quantidade), 0) FROM pedido_itens WHERE pedido_id = p.id),
		       p.subtotal_centavos + coalesce(p.frete_centavos, 0), p.frete_centavos IS NOT NULL, p.criado_em
		FROM pedidos p
		WHERE $1 = '' OR p.status = $1
		ORDER BY p.criado_em DESC
		LIMIT 300`, status)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (Resumo, error) {
		var p Resumo
		var criado time.Time
		err := r.Scan(&p.ID, &p.Codigo, &p.Status, &p.Nome, &p.Entrega, &p.Unidades, &p.TotalCentavos,
			&p.FreteDefinido, &criado)
		p.CriadoEm = criado.Format(time.RFC3339)
		return p, err
	})
}

func (s *Store) Buscar(ctx context.Context, id string) (Pedido, error) {
	return s.buscar(ctx, `p.id = $1`, id)
}

// Atualizar muda o status e/ou o frete. Cancelar devolve os itens ao estoque;
// um pedido cancelado não volta atrás (o estoque já pode ter sido vendido).
func (s *Store) Atualizar(ctx context.Context, usuarioID, id, status string, frete *int64) error {
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var atual string
		err := tx.QueryRow(ctx, `SELECT status FROM pedidos WHERE id = $1 FOR UPDATE`, id).Scan(&atual)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrPedidoInexistente
		}
		if err != nil {
			return err
		}
		if atual == "cancelado" && status != "cancelado" {
			return ErrReabrirCancelado
		}

		if status == "cancelado" && atual != "cancelado" {
			// trava os jogos na mesma ordem (por id) usada em Criar, para não haver deadlock
			if _, err := tx.Exec(ctx, `
				SELECT 1 FROM jogos WHERE id IN (SELECT jogo_id FROM pedido_itens WHERE pedido_id = $1)
				ORDER BY id FOR UPDATE`, id); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `
				UPDATE jogos j SET estoque = j.estoque + i.quantidade
				FROM pedido_itens i WHERE i.pedido_id = $1 AND i.jogo_id = j.id`, id); err != nil {
				return err
			}
		}

		if _, err := tx.Exec(ctx,
			`UPDATE pedidos SET status = $2, frete_centavos = $3 WHERE id = $1`, id, status, frete); err != nil {
			return err
		}
		return admin.Registrar(ctx, tx, usuarioID, "status:"+status, "pedido", id)
	})
	if uuidInvalido(err) {
		return ErrPedidoInexistente
	}
	return err
}
