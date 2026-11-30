package pedidos

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"duas-irmas/backend/internal/admin"
	"duas-irmas/backend/internal/auth"
	"duas-irmas/backend/internal/clientes"
	"duas-irmas/backend/internal/email"
	"duas-irmas/backend/internal/handler"
)

// Pedidos é o que o Handler precisa do Store (interface para facilitar testes).
type Pedidos interface {
	Criar(ctx context.Context, c Cliente, n NovoPedido) (Pedido, bool, error)
	DoCliente(ctx context.Context, clienteID string) ([]Pedido, error)
	Listar(ctx context.Context, status string) ([]Resumo, error)
	Buscar(ctx context.Context, id string) (Pedido, error)
	Atualizar(ctx context.Context, usuarioID, id, status string, frete *int64) error
}

type Handler struct {
	Store   Pedidos
	Email   email.Enviador
	SiteURL string
	// AvisoPara: e-mail da equipe que recebe um aviso a cada pedido novo (opcional).
	AvisoPara string
}

// ------------------------------------------------------------------ cliente

// Criar: POST /api/v1/cliente/pedidos (cliente logado)
func (h *Handler) Criar(w http.ResponseWriter, r *http.Request) {
	c, _ := clientes.ClienteDe(r.Context())

	var n NovoPedido
	if err := json.NewDecoder(r.Body).Decode(&n); err != nil {
		handler.Error(w, http.StatusBadRequest, "dados inválidos")
		return
	}
	n.Normalizar()
	if e := n.Validar(); len(e) > 0 {
		handler.JSON(w, http.StatusUnprocessableEntity, map[string]any{
			"error":  "Revise os campos destacados.",
			"campos": e,
		})
		return
	}

	p, repetido, err := h.Store.Criar(r.Context(), Cliente{ID: c.ID, Email: c.Email}, n)
	var semEstoque ErrEstoque
	switch {
	case errors.As(err, &semEstoque):
		handler.JSON(w, http.StatusConflict, map[string]any{
			"error":         "Alguns jogos do carrinho não estão mais disponíveis na quantidade pedida.",
			"indisponiveis": semEstoque.Itens,
		})
		return
	case err != nil:
		slog.Error("criando pedido", "err", err)
		handler.Error(w, http.StatusInternalServerError, "Não foi possível registrar o pedido agora. Tente novamente.")
		return
	case repetido:
		handler.JSON(w, http.StatusOK, map[string]any{"pedido": p})
		return
	}

	// e-mails depois de gravar: uma falha no envio não desfaz o pedido
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 15*time.Second)
	defer cancel()
	if err := h.Email.Enviar(ctx, emailConfirmacao(p, h.SiteURL)); err != nil {
		slog.Error("enviando confirmação de pedido", "pedido", p.Codigo, "err", err)
	}
	if h.AvisoPara != "" {
		if err := h.Email.Enviar(ctx, emailAvisoEquipe(p, h.AvisoPara, h.SiteURL)); err != nil {
			slog.Error("avisando a equipe do pedido", "pedido", p.Codigo, "err", err)
		}
	}
	handler.JSON(w, http.StatusCreated, map[string]any{"pedido": p})
}

// Meus: GET /api/v1/cliente/pedidos
func (h *Handler) Meus(w http.ResponseWriter, r *http.Request) {
	c, _ := clientes.ClienteDe(r.Context())
	ps, err := h.Store.DoCliente(r.Context(), c.ID)
	if err != nil {
		slog.Error("listando pedidos do cliente", "err", err)
		handler.Error(w, http.StatusInternalServerError, "Não foi possível carregar seus pedidos.")
		return
	}
	if ps == nil {
		ps = []Pedido{}
	}
	handler.JSON(w, http.StatusOK, map[string]any{"pedidos": ps})
}

// ------------------------------------------------------------------ painel

// Listar: GET /api/v1/admin/pedidos?status=pago
func (h *Handler) Listar(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	if status != "" && !StatusValido(status) {
		handler.Error(w, http.StatusBadRequest, "status inválido")
		return
	}
	ps, err := h.Store.Listar(r.Context(), status)
	if err != nil {
		admin.ErroInterno(w, "carregar os pedidos", err)
		return
	}
	if ps == nil {
		ps = []Resumo{}
	}
	handler.JSON(w, http.StatusOK, map[string]any{"pedidos": ps})
}

// Buscar: GET /api/v1/admin/pedidos/{id}
func (h *Handler) Buscar(w http.ResponseWriter, r *http.Request) {
	p, err := h.Store.Buscar(r.Context(), chi.URLParam(r, "id"))
	if errors.Is(err, ErrPedidoInexistente) {
		handler.Error(w, http.StatusNotFound, "pedido não encontrado")
		return
	}
	if err != nil {
		admin.ErroInterno(w, "carregar o pedido", err)
		return
	}
	handler.JSON(w, http.StatusOK, p)
}

// Atualizar: PUT /api/v1/admin/pedidos/{id} {"status": "pago", "frete_centavos": 2500}
// frete_centavos null = frete a combinar.
func (h *Handler) Atualizar(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UsuarioDe(r.Context())
	var body struct {
		Status        string `json:"status"`
		FreteCentavos *int64 `json:"frete_centavos"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		handler.Error(w, http.StatusBadRequest, "dados inválidos")
		return
	}
	e := admin.Erros{}
	if !StatusValido(body.Status) {
		e["status"] = "Escolha um status válido."
	}
	if body.FreteCentavos != nil && *body.FreteCentavos < 0 {
		e["frete_centavos"] = "O frete não pode ser negativo."
	}
	if len(e) > 0 {
		admin.ErroValidacao(w, e)
		return
	}

	id := chi.URLParam(r, "id")
	err := h.Store.Atualizar(r.Context(), u.ID, id, body.Status, body.FreteCentavos)
	switch {
	case errors.Is(err, ErrPedidoInexistente):
		handler.Error(w, http.StatusNotFound, "pedido não encontrado")
	case errors.Is(err, ErrReabrirCancelado):
		admin.ErroValidacao(w, admin.Erros{"status": "Este pedido foi cancelado e os jogos voltaram ao estoque. Para vender de novo, o cliente precisa fazer um pedido novo."})
	case err != nil:
		admin.ErroInterno(w, "salvar o pedido", err)
	default:
		handler.JSON(w, http.StatusOK, map[string]string{"id": id})
	}
}
