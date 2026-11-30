package server

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"duas-irmas/backend/internal/admin"
	"duas-irmas/backend/internal/auth"
	"duas-irmas/backend/internal/catalogo"
	"duas-irmas/backend/internal/clientes"
	"duas-irmas/backend/internal/email"
	"duas-irmas/backend/internal/pedidos"
	"duas-irmas/backend/internal/uploads"
)

type fakeDB struct{ err error }

func (f fakeDB) Ping(context.Context) error { return f.err }

type fakeCatalogo struct{}

func (fakeCatalogo) ListarPublicados(context.Context, int, bool) ([]catalogo.JogoResumo, error) {
	return []catalogo.JogoResumo{}, nil
}
func (fakeCatalogo) Contato(context.Context) (catalogo.Contato, error) {
	return catalogo.Contato{}, nil
}
func (fakeCatalogo) Jogo(_ context.Context, slug string) (catalogo.JogoDetalhe, error) {
	if slug != "catan" {
		return catalogo.JogoDetalhe{}, catalogo.ErrNaoEncontrado
	}
	return catalogo.JogoDetalhe{JogoResumo: catalogo.JogoResumo{Slug: slug, Nome: "Catan"}}, nil
}

// fakeSessoes aceita admin@duasirmasjogos.com / senha-correta e o token "tok".
type fakeSessoes struct{}

var usuarioTeste = auth.Usuario{ID: "u1", Nome: "Admin", Email: "admin@duasirmasjogos.com"}

func (fakeSessoes) Login(_ context.Context, email, senha, _, _ string) (string, auth.Usuario, error) {
	if email == "bloqueado@duasirmasjogos.com" {
		return "", auth.Usuario{}, auth.ErrBloqueado
	}
	if email == usuarioTeste.Email && senha == "senha-correta" {
		return "tok", usuarioTeste, nil
	}
	return "", auth.Usuario{}, auth.ErrCredenciais
}
func (fakeSessoes) Usuario(_ context.Context, token string) (auth.Usuario, error) {
	if token == "tok" {
		return usuarioTeste, nil
	}
	return auth.Usuario{}, auth.ErrSemSessao
}
func (fakeSessoes) Logout(context.Context, string) error { return nil }

type fakeCadastros struct {
	ultimoJogo admin.NovoJogo
	usuario    string
}

func (f *fakeCadastros) Categorias(context.Context) ([]admin.Categoria, error) {
	return []admin.Categoria{{ID: "c1", Nome: "Estratégia"}}, nil
}
func (f *fakeCadastros) Jogos(context.Context) ([]admin.JogoOpcao, error) {
	return []admin.JogoOpcao{}, nil
}
func (f *fakeCadastros) CriarJogo(_ context.Context, uid string, j admin.NovoJogo) (string, error) {
	if j.Slug == "ja-existe" {
		return "", admin.ErrSlugEmUso
	}
	f.usuario, f.ultimoJogo = uid, j
	return "j1", nil
}
func (f *fakeCadastros) Jogo(_ context.Context, id string) (admin.JogoCompleto, error) {
	if id != "j1" {
		return admin.JogoCompleto{}, admin.ErrJogoInexistente
	}
	return admin.JogoCompleto{ID: "j1", NovoJogo: admin.NovoJogo{Nome: "Catan", Slug: "catan", PrecoCentavos: 34990}}, nil
}
func (f *fakeCadastros) AtualizarJogo(_ context.Context, uid, id string, j admin.NovoJogo) error {
	if id != "j1" {
		return admin.ErrJogoInexistente
	}
	f.usuario, f.ultimoJogo = uid, j
	return nil
}

// fakePedidos: "catan" tem 2 unidades em estoque; "p1" é um pedido cancelado.
type fakePedidos struct {
	criados    int
	ultimo     pedidos.NovoPedido
	cliente    pedidos.Cliente
	chaves     map[string]pedidos.Pedido
	atualizado struct {
		status string
		frete  *int64
	}
}

func (f *fakePedidos) Criar(_ context.Context, c pedidos.Cliente, n pedidos.NovoPedido) (pedidos.Pedido, bool, error) {
	if p, ok := f.chaves[n.IdempotencyKey]; ok && n.IdempotencyKey != "" {
		return p, true, nil
	}
	for _, it := range n.Itens {
		if it.Slug == "catan" && it.Quantidade > 2 {
			return pedidos.Pedido{}, false, pedidos.ErrEstoque{Itens: []pedidos.Indisponivel{{Slug: "catan", Nome: "Catan", Disponivel: 2}}}
		}
	}
	f.criados++
	f.ultimo, f.cliente = n, c
	p := pedidos.Pedido{ID: "p9", Codigo: "DI-ABC234", Nome: n.Nome, Email: c.Email, Telefone: n.Telefone,
		Entrega: n.Entrega, SubtotalCentavos: 69980, TotalCentavos: 69980,
		Itens: []pedidos.Item{{Slug: "catan", Nome: "Catan", PrecoUnitCentavos: 34990, Quantidade: 2}}}
	if f.chaves == nil {
		f.chaves = map[string]pedidos.Pedido{}
	}
	f.chaves[n.IdempotencyKey] = p
	return p, false, nil
}
func (f *fakePedidos) DoCliente(context.Context, string) ([]pedidos.Pedido, error) {
	return nil, nil
}
func (f *fakePedidos) Listar(context.Context, string) ([]pedidos.Resumo, error) {
	return nil, nil
}
func (f *fakePedidos) Buscar(_ context.Context, id string) (pedidos.Pedido, error) {
	if id != "p1" {
		return pedidos.Pedido{}, pedidos.ErrPedidoInexistente
	}
	return pedidos.Pedido{ID: "p1", Status: "cancelado"}, nil
}
func (f *fakePedidos) Atualizar(_ context.Context, _, id, status string, frete *int64) error {
	switch {
	case id != "p1" && id != "p2":
		return pedidos.ErrPedidoInexistente
	case id == "p1" && status != "cancelado":
		return pedidos.ErrReabrirCancelado
	}
	f.atualizado.status, f.atualizado.frete = status, frete
	return nil
}

// fakeAcessos: token "link-ok" é de quem já é cliente; "link-novo" é primeiro acesso
type fakeAcessos struct{ pedidos []string }

func (f *fakeAcessos) CriarLink(_ context.Context, e, _ string) (string, error) {
	if e == "spam@exemplo.com" {
		return "", clientes.ErrMuitosPedidos
	}
	f.pedidos = append(f.pedidos, e)
	return "tok/com+caracteres", nil
}
func (f *fakeAcessos) Verificar(_ context.Context, token, nome, _, _ string) (string, clientes.Cliente, error) {
	switch {
	case token == "link-ok":
		return "sess", clientes.Cliente{ID: "c1", Nome: "Maria", Email: "maria@exemplo.com"}, nil
	case token == "link-novo" && nome == "":
		return "", clientes.Cliente{}, clientes.ErrPrecisaNome
	case token == "link-novo":
		return "sess", clientes.Cliente{ID: "c2", Nome: nome, Email: "novo@exemplo.com"}, nil
	}
	return "", clientes.Cliente{}, clientes.ErrLinkInvalido
}
func (f *fakeAcessos) Cliente(_ context.Context, s string) (clientes.Cliente, error) {
	if s == "sess" {
		return clientes.Cliente{ID: "c1", Nome: "Maria", Email: "maria@exemplo.com"}, nil
	}
	return clientes.Cliente{}, clientes.ErrSemSessao
}
func (f *fakeAcessos) Logout(context.Context, string) error { return nil }

type fakeEmail struct{ enviados []email.Mensagem }

func (f *fakeEmail) Enviar(_ context.Context, m email.Mensagem) error {
	f.enviados = append(f.enviados, m)
	return nil
}

type fakeAssinador struct{ chave, tipo string }

func (f *fakeAssinador) Assinar(_ context.Context, chave, tipo string, _ int64) (string, map[string]string, error) {
	f.chave, f.tipo = chave, tipo
	return "https://conta.r2.cloudflarestorage.com/fotos/" + chave + "?X-Amz-Signature=abc",
		map[string]string{"Content-Type": tipo}, nil
}

var assinador *fakeAssinador

func newTestServer(db fakeDB) http.Handler {
	h, _ := newTestServerCom(db)
	return h
}

var (
	ultimoEmail   *fakeEmail
	ultimoPedidos *fakePedidos
)

func newTestServerCom(db fakeDB) (http.Handler, *fakeCadastros) {
	cad := &fakeCadastros{}
	ultimoEmail = &fakeEmail{}
	ultimoPedidos = &fakePedidos{}
	assinador = &fakeAssinador{}
	up := uploads.NewHandler(uploads.Config{PublicURL: "https://img.duasirmasjogos.com.br/"})
	up.Assinador = assinador
	return New(Deps{
		Logger:   slog.New(slog.NewTextHandler(io.Discard, nil)),
		DB:       db,
		Catalogo: fakeCatalogo{},
		Auth:     &auth.Handler{Sessoes: fakeSessoes{}},
		Admin:    admin.NewHandler(cad),
		Clientes: &clientes.Handler{Store: &fakeAcessos{}, Email: ultimoEmail, SiteURL: "https://duasirmasjogos.com.br"},
		Pedidos: &pedidos.Handler{Store: ultimoPedidos, Email: ultimoEmail, SiteURL: "https://duasirmasjogos.com.br",
			AvisoPara: "equipe@duasirmasjogos.com.br"},
		Uploads:     up,
		CORSOrigins: []string{"https://duasirmasjogos.com.br"},
	}), cad
}

func req(h http.Handler, method, path, body string, cookie bool) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	if cookie {
		r.AddCookie(&http.Cookie{Name: auth.CookieNome, Value: "tok"})
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	return rec
}

func TestRoutes(t *testing.T) {
	h := newTestServer(fakeDB{})

	tests := []struct {
		method, path string
		want         int
	}{
		{"GET", "/health", http.StatusOK},
		{"GET", "/ready", http.StatusOK},
		{"GET", "/api/v1/ping", http.StatusOK},
		{"GET", "/api/v1/jogos", http.StatusOK},
		{"GET", "/api/v1/jogos?destaque=1&limite=4", http.StatusOK},
		{"GET", "/api/v1/contato", http.StatusOK},
		{"GET", "/api/v1/jogos/catan", http.StatusOK},
		{"GET", "/api/v1/jogos/nao-existe", http.StatusNotFound},
		{"POST", "/health", http.StatusMethodNotAllowed},
		{"GET", "/nao-existe", http.StatusNotFound},
	}

	for _, tt := range tests {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(tt.method, tt.path, nil))
		if rec.Code != tt.want {
			t.Errorf("%s %s: status = %d, esperado %d", tt.method, tt.path, rec.Code, tt.want)
		}
	}
}

func TestPanicVira500(t *testing.T) {
	r := newTestServer(fakeDB{}).(*chi.Mux)
	r.Get("/boom", func(http.ResponseWriter, *http.Request) { panic("boom") })

	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest("GET", "/boom", nil))
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, esperado 500", rec.Code)
	}
}

func TestDBDown(t *testing.T) {
	h := newTestServer(fakeDB{err: errors.New("conexão recusada")})

	if rec := req(h, "GET", "/health", "", false); rec.Code != http.StatusOK {
		t.Fatalf("/health status = %d, esperado 200", rec.Code)
	}
	if rec := req(h, "GET", "/ready", "", false); rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("/ready status = %d, esperado 503", rec.Code)
	}
}

func TestLogin(t *testing.T) {
	h := newTestServer(fakeDB{})

	// senha errada
	rec := req(h, "POST", "/api/v1/admin/login", `{"email":"admin@duasirmasjogos.com","senha":"errada"}`, false)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("senha errada: status = %d, esperado 401", rec.Code)
	}
	if len(rec.Result().Cookies()) != 0 {
		t.Fatal("senha errada não deveria criar cookie")
	}

	// bloqueado
	rec = req(h, "POST", "/api/v1/admin/login", `{"email":"bloqueado@duasirmasjogos.com","senha":"x"}`, false)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("bloqueado: status = %d, esperado 429", rec.Code)
	}

	// certo
	rec = req(h, "POST", "/api/v1/admin/login", `{"email":"admin@duasirmasjogos.com","senha":"senha-correta"}`, false)
	if rec.Code != http.StatusOK {
		t.Fatalf("login: status = %d, esperado 200", rec.Code)
	}
	cookies := rec.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != auth.CookieNome || cookies[0].Value != "tok" {
		t.Fatalf("cookie inesperado: %+v", cookies)
	}
	c := cookies[0]
	if !c.HttpOnly || c.SameSite != http.SameSiteLaxMode || c.Path != "/api/v1/admin" {
		t.Fatalf("cookie sem as proteções esperadas: %+v", c)
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("respostas do admin deveriam ter Cache-Control: no-store")
	}
}

func TestLoginExigeJSON(t *testing.T) {
	h := newTestServer(fakeDB{})
	r := httptest.NewRequest("POST", "/api/v1/admin/login", strings.NewReader("email=a&senha=b"))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	if rec.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("form HTML: status = %d, esperado 415", rec.Code)
	}
}

func TestRotasProtegidas(t *testing.T) {
	h := newTestServer(fakeDB{})

	for _, rt := range []struct{ method, path string }{
		{"GET", "/api/v1/admin/me"},
		{"GET", "/api/v1/admin/categorias"},
		{"GET", "/api/v1/admin/jogos"},
		{"POST", "/api/v1/admin/jogos"},
		{"GET", "/api/v1/admin/jogos/j1"},
		{"PUT", "/api/v1/admin/jogos/j1"},
		{"GET", "/api/v1/admin/pedidos"},
		{"GET", "/api/v1/admin/pedidos/p1"},
		{"PUT", "/api/v1/admin/pedidos/p1"},
	} {
		body := ""
		if rt.method == "POST" || rt.method == "PUT" {
			body = "{}"
		}
		if rec := req(h, rt.method, rt.path, body, false); rec.Code != http.StatusUnauthorized {
			t.Errorf("%s %s sem login: status = %d, esperado 401", rt.method, rt.path, rec.Code)
		}
	}

	if rec := req(h, "GET", "/api/v1/admin/me", "", true); rec.Code != http.StatusOK {
		t.Fatalf("/me com login: status = %d, esperado 200", rec.Code)
	}
}

func TestCriarJogo(t *testing.T) {
	h, cad := newTestServerCom(fakeDB{})

	// inválido
	rec := req(h, "POST", "/api/v1/admin/jogos", `{"nome":"","slug":"Catan Clássico","jogadores_min":5,"jogadores_max":3}`, true)
	if rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("inválido: status = %d, esperado 422", rec.Code)
	}
	for _, campo := range []string{`"nome"`, `"slug"`, `"preco_centavos"`, `"jogadores"`} {
		if !strings.Contains(rec.Body.String(), campo) {
			t.Errorf("esperava erro no campo %s: %s", campo, rec.Body.String())
		}
	}

	// preço "de" menor que o preço de venda
	rec = req(h, "POST", "/api/v1/admin/jogos", `{"nome":"X","slug":"x","preco_centavos":1000,"preco_de_centavos":900}`, true)
	if rec.Code != http.StatusUnprocessableEntity || !strings.Contains(rec.Body.String(), "preco_de_centavos") {
		t.Fatalf("preço de: status = %d, body = %s", rec.Code, rec.Body.String())
	}

	// publicar sem foto
	rec = req(h, "POST", "/api/v1/admin/jogos", `{"nome":"X","slug":"x","preco_centavos":1000,"status":"publicado"}`, true)
	if rec.Code != http.StatusUnprocessableEntity || !strings.Contains(rec.Body.String(), "capa_url") {
		t.Fatalf("publicar sem foto: status = %d, body = %s", rec.Code, rec.Body.String())
	}

	// slug duplicado
	rec = req(h, "POST", "/api/v1/admin/jogos", `{"nome":"X","slug":"ja-existe","preco_centavos":1000}`, true)
	if rec.Code != http.StatusUnprocessableEntity || !strings.Contains(rec.Body.String(), "slug") {
		t.Fatalf("slug duplicado: status = %d, body = %s", rec.Code, rec.Body.String())
	}

	// válido
	rec = req(h, "POST", "/api/v1/admin/jogos", `{
		"nome":" Catan ","slug":"catan","preco_centavos":34990,"preco_de_centavos":0,"estoque":4,
		"jogadores_min":3,"jogadores_max":4,"conteudo":["Tabuleiro", "  ", "95 cartas"]
	}`, true)
	if rec.Code != http.StatusCreated {
		t.Fatalf("válido: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	j := cad.ultimoJogo
	if cad.usuario != usuarioTeste.ID {
		t.Errorf("criado_por = %q, esperado %q", cad.usuario, usuarioTeste.ID)
	}
	if j.Nome != "Catan" || j.Status != "rascunho" || len(j.Conteudo) != 2 || j.PrecoDeCentavos != nil {
		t.Errorf("normalização inesperada: %+v", j)
	}
}

func TestEditarJogo(t *testing.T) {
	h, cad := newTestServerCom(fakeDB{})

	if rec := req(h, "GET", "/api/v1/admin/jogos/j1", "", true); rec.Code != http.StatusOK ||
		!strings.Contains(rec.Body.String(), `"slug":"catan"`) {
		t.Fatalf("GET jogo: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if rec := req(h, "GET", "/api/v1/admin/jogos/nao-existe", "", true); rec.Code != http.StatusNotFound {
		t.Fatalf("GET jogo inexistente: status = %d, esperado 404", rec.Code)
	}

	rec := req(h, "PUT", "/api/v1/admin/jogos/j1", `{"nome":"Catan 30 anos","slug":"catan-30-anos","preco_centavos":39990,
		"status":"publicado","capa_url":"https://img.exemplo.com/catan.jpg","capa_alt":"Caixa do Catan"}`, true)
	if rec.Code != http.StatusOK {
		t.Fatalf("PUT jogo: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if cad.ultimoJogo.Nome != "Catan 30 anos" || cad.usuario != usuarioTeste.ID {
		t.Errorf("atualização inesperada: %+v", cad.ultimoJogo)
	}

	if rec := req(h, "PUT", "/api/v1/admin/jogos/j9", `{"nome":"a","slug":"a","preco_centavos":100}`, true); rec.Code != http.StatusNotFound {
		t.Fatalf("PUT inexistente: status = %d, esperado 404", rec.Code)
	}
}

// reqCliente faz a requisição logado como cliente (sessão "sess" = Maria).
func reqCliente(h http.Handler, method, path, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	r.AddCookie(&http.Cookie{Name: clientes.CookieNome, Value: "sess"})
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	return rec
}

func TestCriarPedido(t *testing.T) {
	h := newTestServer(fakeDB{})
	valido := `{"nome":"Maria Souza","telefone":"+55 (11) 98765-4321","entrega":"retirada",
		"cep":"01000-000","itens":[{"slug":"catan","quantidade":1},{"slug":" CATAN ","quantidade":1}],
		"idempotency_key":"chave-12345678"}`

	// sem login
	if rec := req(h, "POST", "/api/v1/cliente/pedidos", valido, false); rec.Code != http.StatusUnauthorized {
		t.Fatalf("sem login: status = %d, esperado 401", rec.Code)
	}

	// envio sem endereço, carrinho vazio, telefone curto
	rec := reqCliente(h, "POST", "/api/v1/cliente/pedidos", `{"nome":"Maria","telefone":"1234","entrega":"envio","itens":[]}`)
	if rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("inválido: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	for _, campo := range []string{`"telefone"`, `"cep"`, `"logradouro"`, `"uf"`, `"itens"`} {
		if !strings.Contains(rec.Body.String(), campo) {
			t.Errorf("esperava erro no campo %s: %s", campo, rec.Body.String())
		}
	}

	// sem estoque
	rec = reqCliente(h, "POST", "/api/v1/cliente/pedidos", strings.Replace(valido, `"quantidade":1}]`, `"quantidade":5}]`, 1))
	if rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), `"disponivel":2`) {
		t.Fatalf("sem estoque: status = %d, body = %s", rec.Code, rec.Body.String())
	}

	// válido: itens repetidos são somados, telefone normalizado, e-mail vem da sessão
	rec = reqCliente(h, "POST", "/api/v1/cliente/pedidos", valido)
	if rec.Code != http.StatusCreated || !strings.Contains(rec.Body.String(), "DI-ABC234") {
		t.Fatalf("válido: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	n := ultimoPedidos.ultimo
	if len(n.Itens) != 1 || n.Itens[0].Quantidade != 2 || n.Telefone != "11987654321" || n.Cep != "" {
		t.Errorf("normalização inesperada: %+v", n)
	}
	if ultimoPedidos.cliente.Email != "maria@exemplo.com" || ultimoPedidos.cliente.ID != "c1" {
		t.Errorf("cliente inesperado: %+v", ultimoPedidos.cliente)
	}
	if len(ultimoEmail.enviados) != 2 {
		t.Fatalf("esperava confirmação + aviso à equipe, foram %d e-mails", len(ultimoEmail.enviados))
	}
	if m := ultimoEmail.enviados[0]; m.Para != "maria@exemplo.com" || !strings.Contains(m.Assunto, "DI-ABC234") ||
		!strings.Contains(m.Texto, "R$ 699,80") {
		t.Errorf("confirmação inesperada: %s / %s", m.Assunto, m.Texto)
	}
	if ultimoEmail.enviados[1].Para != "equipe@duasirmasjogos.com.br" {
		t.Errorf("aviso foi para %q", ultimoEmail.enviados[1].Para)
	}

	// clique duplo: mesma chave devolve o mesmo pedido, sem criar outro nem reenviar e-mail
	rec = reqCliente(h, "POST", "/api/v1/cliente/pedidos", valido)
	if rec.Code != http.StatusOK || ultimoPedidos.criados != 1 || len(ultimoEmail.enviados) != 2 {
		t.Fatalf("repetido: status = %d, criados = %d, e-mails = %d", rec.Code, ultimoPedidos.criados, len(ultimoEmail.enviados))
	}

	if rec := reqCliente(h, "GET", "/api/v1/cliente/pedidos", ""); rec.Code != http.StatusOK ||
		!strings.Contains(rec.Body.String(), `"pedidos":[]`) {
		t.Fatalf("meus pedidos: status = %d, body = %s", rec.Code, rec.Body.String())
	}
}

func TestAtualizarPedido(t *testing.T) {
	h := newTestServer(fakeDB{})

	if rec := req(h, "PUT", "/api/v1/admin/pedidos/p2", `{"status":"voando"}`, true); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("status inválido: status = %d, esperado 422", rec.Code)
	}
	if rec := req(h, "PUT", "/api/v1/admin/pedidos/p2", `{"status":"pago","frete_centavos":-1}`, true); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("frete negativo: status = %d, esperado 422", rec.Code)
	}
	if rec := req(h, "PUT", "/api/v1/admin/pedidos/p1", `{"status":"pago"}`, true); rec.Code != http.StatusUnprocessableEntity ||
		!strings.Contains(rec.Body.String(), "cancelado") {
		t.Fatalf("reabrir cancelado: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if rec := req(h, "PUT", "/api/v1/admin/pedidos/p9", `{"status":"pago"}`, true); rec.Code != http.StatusNotFound {
		t.Fatalf("inexistente: status = %d, esperado 404", rec.Code)
	}

	rec := req(h, "PUT", "/api/v1/admin/pedidos/p2", `{"status":"enviado","frete_centavos":2590}`, true)
	if rec.Code != http.StatusOK || ultimoPedidos.atualizado.status != "enviado" || *ultimoPedidos.atualizado.frete != 2590 {
		t.Fatalf("atualizar: status = %d, gravado = %+v", rec.Code, ultimoPedidos.atualizado)
	}

	if rec := req(h, "GET", "/api/v1/admin/pedidos?status=xyz", "", true); rec.Code != http.StatusBadRequest {
		t.Fatalf("filtro inválido: status = %d, esperado 400", rec.Code)
	}
	if rec := req(h, "GET", "/api/v1/admin/pedidos?status=pago", "", true); rec.Code != http.StatusOK {
		t.Fatalf("listar: status = %d", rec.Code)
	}
}

func TestLinkCliente(t *testing.T) {
	h := newTestServer(fakeDB{})

	if rec := req(h, "POST", "/api/v1/cliente/link", `{"email":"sem-arroba"}`, false); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("e-mail inválido: status = %d, esperado 422", rec.Code)
	}
	if rec := req(h, "POST", "/api/v1/cliente/link", `{"email":"spam@exemplo.com"}`, false); rec.Code != http.StatusTooManyRequests {
		t.Fatalf("muitos pedidos: status = %d, esperado 429", rec.Code)
	}

	rec := req(h, "POST", "/api/v1/cliente/link", `{"email":"  Maria@Exemplo.com "}`, false)
	if rec.Code != http.StatusAccepted {
		t.Fatalf("pedir link: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if len(ultimoEmail.enviados) != 1 {
		t.Fatalf("esperava 1 e-mail, foram %d", len(ultimoEmail.enviados))
	}
	m := ultimoEmail.enviados[0]
	if m.Para != "maria@exemplo.com" {
		t.Errorf("e-mail não normalizado: %q", m.Para)
	}
	// token com caracteres especiais precisa ir escapado no link
	link := "https://duasirmasjogos.com.br/entrar/verificar?token=tok%2Fcom%2Bcaracteres"
	if !strings.Contains(m.Texto, link) || !strings.Contains(m.HTML, link) {
		t.Errorf("link ausente ou mal formado no e-mail:\n%s", m.Texto)
	}
}

func TestVerificarCliente(t *testing.T) {
	h := newTestServer(fakeDB{})

	rec := req(h, "POST", "/api/v1/cliente/verificar", `{"token":"vencido"}`, false)
	if rec.Code != http.StatusGone {
		t.Fatalf("link inválido: status = %d, esperado 410", rec.Code)
	}

	// primeiro acesso sem nome: pede o nome
	rec = req(h, "POST", "/api/v1/cliente/verificar", `{"token":"link-novo"}`, false)
	if rec.Code != http.StatusUnprocessableEntity || !strings.Contains(rec.Body.String(), `"precisa_nome":true`) {
		t.Fatalf("sem nome: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	// nome curto demais
	rec = req(h, "POST", "/api/v1/cliente/verificar", `{"token":"link-novo","nome":"A"}`, false)
	if rec.Code != http.StatusUnprocessableEntity || !strings.Contains(rec.Body.String(), `"nome"`) {
		t.Fatalf("nome curto: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	// com nome: cria e entra (espaços extras são limpos)
	rec = req(h, "POST", "/api/v1/cliente/verificar", `{"token":"link-novo","nome":"  Ana   Lima "}`, false)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"nome":"Ana Lima"`) {
		t.Fatalf("com nome: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	c := rec.Result().Cookies()
	if len(c) != 1 || c[0].Name != clientes.CookieNome || !c[0].HttpOnly || c[0].Path != "/api/v1/cliente" {
		t.Fatalf("cookie inesperado: %+v", c)
	}

	// cookie de cliente não abre o painel, e vice-versa
	r := httptest.NewRequest("GET", "/api/v1/admin/me", nil)
	r.AddCookie(&http.Cookie{Name: clientes.CookieNome, Value: "sess"})
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("cookie de cliente no painel: status = %d, esperado 401", w.Code)
	}
	r = httptest.NewRequest("GET", "/api/v1/cliente/me", nil)
	r.AddCookie(&http.Cookie{Name: auth.CookieNome, Value: "tok"})
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("cookie de admin na área do cliente: status = %d, esperado 401", w.Code)
	}

	r = httptest.NewRequest("GET", "/api/v1/cliente/me", nil)
	r.AddCookie(&http.Cookie{Name: clientes.CookieNome, Value: "sess"})
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "Maria") {
		t.Fatalf("/cliente/me: status = %d, body = %s", w.Code, w.Body.String())
	}
}

func TestCORS(t *testing.T) {
	h := newTestServer(fakeDB{})

	preflight := func(origem string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("OPTIONS", "/api/v1/admin/login", nil)
		r.Header.Set("Origin", origem)
		r.Header.Set("Access-Control-Request-Method", "POST")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}

	w := preflight("https://duasirmasjogos.com.br")
	if w.Code != http.StatusNoContent ||
		w.Header().Get("Access-Control-Allow-Origin") != "https://duasirmasjogos.com.br" ||
		w.Header().Get("Access-Control-Allow-Credentials") != "true" {
		t.Fatalf("origem permitida: status = %d, headers = %v", w.Code, w.Header())
	}

	w = preflight("https://site-malicioso.com")
	if w.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("origem desconhecida não deveria ser liberada: %v", w.Header())
	}
	if strings.Contains(w.Header().Get("Access-Control-Allow-Origin"), "*") {
		t.Fatal("nunca usar * com cookies")
	}
}

func TestUploads(t *testing.T) {
	h := newTestServer(fakeDB{})

	if rec := req(h, "POST", "/api/v1/admin/uploads", `{"content_type":"image/jpeg","tamanho":1000}`, false); rec.Code != http.StatusUnauthorized {
		t.Fatalf("sem login: status = %d, esperado 401", rec.Code)
	}
	if rec := req(h, "POST", "/api/v1/admin/uploads", `{"content_type":"application/pdf","tamanho":1000}`, true); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("pdf: status = %d, esperado 422", rec.Code)
	}
	if rec := req(h, "POST", "/api/v1/admin/uploads", `{"content_type":"image/jpeg","tamanho":20000000}`, true); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("20 MB: status = %d, esperado 422", rec.Code)
	}

	rec := req(h, "POST", "/api/v1/admin/uploads", `{"content_type":"image/webp","tamanho":300000}`, true)
	if rec.Code != http.StatusOK {
		t.Fatalf("válido: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if !strings.HasPrefix(assinador.chave, "jogos/") || !strings.HasSuffix(assinador.chave, ".webp") || assinador.tipo != "image/webp" {
		t.Errorf("chave/tipo inesperados: %q %q", assinador.chave, assinador.tipo)
	}
	if !strings.Contains(rec.Body.String(), `"public_url":"https://img.duasirmasjogos.com.br/`+assinador.chave+`"`) {
		t.Errorf("URL pública inesperada: %s", rec.Body.String())
	}

	// sem R2 configurado: 503 e o painel cai para o campo de URL
	semR2 := uploads.NewHandler(uploads.Config{})
	w := httptest.NewRecorder()
	semR2.Assinar(w, httptest.NewRequest("POST", "/", strings.NewReader(`{}`)))
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("sem R2: status = %d, esperado 503", w.Code)
	}
}
