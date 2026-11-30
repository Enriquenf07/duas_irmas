package admin

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"

	"duas-irmas/backend/internal/auth"
	"duas-irmas/backend/internal/handler"
)

// Cadastros é o que o Handler precisa do Store (interface para facilitar testes).
type Cadastros interface {
	Categorias(ctx context.Context) ([]Categoria, error)
	Jogos(ctx context.Context) ([]JogoOpcao, error)
	Jogo(ctx context.Context, id string) (JogoCompleto, error)
	CriarJogo(ctx context.Context, usuarioID string, j NovoJogo) (string, error)
	AtualizarJogo(ctx context.Context, usuarioID, id string, j NovoJogo) error
}

type Handler struct {
	Store Cadastros
}

func NewHandler(s Cadastros) *Handler {
	return &Handler{Store: s}
}

// ErroValidacao responde 422 com os erros por campo.
func ErroValidacao(w http.ResponseWriter, e Erros) {
	handler.JSON(w, http.StatusUnprocessableEntity, map[string]any{
		"error":  "Revise os campos destacados.",
		"campos": e,
	})
}

// ErroInterno registra o erro e responde 500.
func ErroInterno(w http.ResponseWriter, msg string, err error) {
	slog.Error(msg, "err", err)
	handler.Error(w, http.StatusInternalServerError, "não foi possível concluir: "+msg)
}

// ------------------------------------------------------------------ listas

func (h *Handler) Categorias(w http.ResponseWriter, r *http.Request) {
	cs, err := h.Store.Categorias(r.Context())
	if err != nil {
		ErroInterno(w, "carregar as categorias", err)
		return
	}
	handler.JSON(w, http.StatusOK, map[string]any{"categorias": cs})
}

func (h *Handler) Jogos(w http.ResponseWriter, r *http.Request) {
	js, err := h.Store.Jogos(r.Context())
	if err != nil {
		ErroInterno(w, "carregar os jogos", err)
		return
	}
	handler.JSON(w, http.StatusOK, map[string]any{"jogos": js})
}

// ------------------------------------------------------------------ jogos

func lerJogo(w http.ResponseWriter, r *http.Request) (NovoJogo, bool) {
	var j NovoJogo
	if err := json.NewDecoder(r.Body).Decode(&j); err != nil {
		handler.Error(w, http.StatusBadRequest, "dados inválidos")
		return j, false
	}
	j.Normalizar()
	if e := j.Validar(); len(e) > 0 {
		ErroValidacao(w, e)
		return j, false
	}
	return j, true
}

// responderErroJogo trata os erros comuns a criar e editar; devolve false se não tratou.
func responderErroJogo(w http.ResponseWriter, err error) bool {
	switch {
	case errors.Is(err, ErrSlugEmUso):
		ErroValidacao(w, Erros{"slug": "Já existe um jogo com esse endereço. Escolha outro."})
	case errors.Is(err, ErrCategoriaInvalida):
		ErroValidacao(w, Erros{"categoria": "Categoria não encontrada."})
	case errors.Is(err, ErrJogoInexistente):
		handler.Error(w, http.StatusNotFound, "jogo não encontrado")
	default:
		return false
	}
	return true
}

func (h *Handler) Jogo(w http.ResponseWriter, r *http.Request) {
	j, err := h.Store.Jogo(r.Context(), chi.URLParam(r, "id"))
	if errors.Is(err, ErrJogoInexistente) {
		handler.Error(w, http.StatusNotFound, "jogo não encontrado")
		return
	}
	if err != nil {
		ErroInterno(w, "carregar o jogo", err)
		return
	}
	handler.JSON(w, http.StatusOK, j)
}

func (h *Handler) CriarJogo(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UsuarioDe(r.Context())
	j, ok := lerJogo(w, r)
	if !ok {
		return
	}
	id, err := h.Store.CriarJogo(r.Context(), u.ID, j)
	if err != nil {
		if !responderErroJogo(w, err) {
			ErroInterno(w, "salvar o jogo", err)
		}
		return
	}
	handler.JSON(w, http.StatusCreated, map[string]string{"id": id, "slug": j.Slug})
}

func (h *Handler) AtualizarJogo(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UsuarioDe(r.Context())
	j, ok := lerJogo(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	if err := h.Store.AtualizarJogo(r.Context(), u.ID, id, j); err != nil {
		if !responderErroJogo(w, err) {
			ErroInterno(w, "salvar o jogo", err)
		}
		return
	}
	handler.JSON(w, http.StatusOK, map[string]string{"id": id, "slug": j.Slug})
}
