package server

import (
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"

	"duas-irmas/backend/internal/admin"
	"duas-irmas/backend/internal/auth"
	"duas-irmas/backend/internal/clientes"
	"duas-irmas/backend/internal/handler"
	"duas-irmas/backend/internal/middleware"
	"duas-irmas/backend/internal/pedidos"
	"duas-irmas/backend/internal/uploads"
)

type Deps struct {
	Logger   *slog.Logger
	DB       handler.Pinger
	Catalogo handler.Catalogo
	Auth     *auth.Handler
	Admin    *admin.Handler
	Clientes *clientes.Handler
	Pedidos  *pedidos.Handler
	Uploads  *uploads.Handler
	// origens que podem chamar a API pelo navegador (ver middleware.CORS)
	CORSOrigins []string
}

// New monta o roteador com todas as rotas e middlewares.
func New(d Deps) http.Handler {
	h := handler.New(d.DB, d.Catalogo)

	r := chi.NewRouter()
	r.Use(chimw.RequestID)
	r.Use(chimw.RealIP)
	r.Use(middleware.Recover(d.Logger))
	r.Use(middleware.Logger(d.Logger))
	r.Use(middleware.CORS(d.CORSOrigins))

	r.NotFound(func(w http.ResponseWriter, r *http.Request) {
		handler.Error(w, http.StatusNotFound, "rota não encontrada")
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
		handler.Error(w, http.StatusMethodNotAllowed, "método não permitido")
	})

	r.Get("/health", h.Health)
	r.Get("/ready", h.Ready)

	r.Route("/api/v1", func(r chi.Router) {
		// públicas
		r.Get("/ping", h.Ping)
		r.Get("/jogos", h.ListarJogos)
		r.Get("/jogos/{slug}", h.Jogo)
		r.Get("/contato", h.Contato)

		// área do cliente (login por link no e-mail)
		r.Route("/cliente", func(r chi.Router) {
			r.Use(auth.ExigirJSON)
			r.Use(middleware.NoStore)

			r.Post("/link", d.Clientes.PedirLink)
			r.Post("/verificar", d.Clientes.Verificar)
			r.Post("/logout", d.Clientes.Logout)

			r.Group(func(r chi.Router) {
				r.Use(d.Clientes.Exigir)
				r.Get("/me", d.Clientes.Me)
				r.Get("/pedidos", d.Pedidos.Meus)
				r.Post("/pedidos", d.Pedidos.Criar)
			})
		})

		// painel administrativo
		r.Route("/admin", func(r chi.Router) {
			r.Use(auth.ExigirJSON)
			r.Use(middleware.NoStore)

			r.Post("/login", d.Auth.Login)
			r.Post("/logout", d.Auth.Logout)

			r.Group(func(r chi.Router) {
				r.Use(d.Auth.Exigir)
				r.Get("/me", d.Auth.Me)
				r.Get("/categorias", d.Admin.Categorias)
				r.Get("/jogos", d.Admin.Jogos)
				r.Post("/jogos", d.Admin.CriarJogo)
				r.Get("/jogos/{id}", d.Admin.Jogo)
				r.Put("/jogos/{id}", d.Admin.AtualizarJogo)
				r.Get("/pedidos", d.Pedidos.Listar)
				r.Get("/pedidos/{id}", d.Pedidos.Buscar)
				r.Put("/pedidos/{id}", d.Pedidos.Atualizar)
				r.Get("/uploads", d.Uploads.Status)
				r.Post("/uploads", d.Uploads.Assinar)
			})
		})
	})

	return r
}
