// Package admin tem os cadastros do painel (jogos e categorias).
package admin

import (
	"regexp"
	"strings"
)

// Erros de validação: campo -> mensagem, para o formulário mostrar ao lado de cada campo.
type Erros map[string]string

var reSlug = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

type NovoJogo struct {
	Nome            string   `json:"nome"`
	Slug            string   `json:"slug"`
	Editora         string   `json:"editora"`
	CategoriaID     string   `json:"categoria_id"`
	CategoriaNova   string   `json:"categoria_nova"`
	Descricao       string   `json:"descricao"`
	JogadoresMin    *int     `json:"jogadores_min"`
	JogadoresMax    *int     `json:"jogadores_max"`
	DuracaoMinutos  *int     `json:"duracao_minutos"`
	IdadeMinima     *int     `json:"idade_minima"`
	Conteudo        []string `json:"conteudo"`
	PrecoCentavos   int64    `json:"preco_centavos"`
	PrecoDeCentavos *int64   `json:"preco_de_centavos"`
	Estoque         int      `json:"estoque"`
	Destaque        bool     `json:"destaque"`
	CapaURL         string   `json:"capa_url"`
	CapaAlt         string   `json:"capa_alt"`
	Status          string   `json:"status"`
}

func limparLista(itens []string) []string {
	out := []string{}
	for _, i := range itens {
		if i = strings.TrimSpace(i); i != "" {
			out = append(out, i)
		}
	}
	return out
}

// Normalizar tira espaços e itens vazios antes de validar e gravar.
func (j *NovoJogo) Normalizar() {
	for _, p := range []*string{&j.Nome, &j.Slug, &j.Editora, &j.CategoriaID, &j.CategoriaNova,
		&j.Descricao, &j.CapaURL, &j.CapaAlt, &j.Status} {
		*p = strings.TrimSpace(*p)
	}
	j.Slug = strings.ToLower(j.Slug)
	j.Conteudo = limparLista(j.Conteudo)
	if j.Status == "" {
		j.Status = "rascunho"
	}
	if j.PrecoDeCentavos != nil && *j.PrecoDeCentavos == 0 {
		j.PrecoDeCentavos = nil
	}
}

func (j *NovoJogo) Validar() Erros {
	e := Erros{}
	if j.Nome == "" {
		e["nome"] = "Informe o nome do jogo."
	}
	switch {
	case j.Slug == "":
		e["slug"] = "Informe o endereço da página."
	case !reSlug.MatchString(j.Slug):
		e["slug"] = "Use só letras minúsculas sem acento, números e hífens (ex.: catan-edicao-30-anos)."
	}
	if j.Status != "rascunho" && j.Status != "publicado" {
		e["status"] = "Status inválido."
	}
	if j.CategoriaID != "" && j.CategoriaNova != "" {
		e["categoria"] = "Escolha uma categoria existente ou crie uma nova, não as duas."
	}

	if j.PrecoCentavos <= 0 {
		e["preco_centavos"] = "Informe o preço de venda."
	}
	if j.PrecoDeCentavos != nil && *j.PrecoDeCentavos <= j.PrecoCentavos {
		e["preco_de_centavos"] = "O preço “de” precisa ser maior que o preço de venda (ou deixe em branco)."
	}
	if j.Estoque < 0 {
		e["estoque"] = "O estoque não pode ser negativo."
	}

	if j.JogadoresMin != nil && (*j.JogadoresMin < 1 || *j.JogadoresMin > 99) {
		e["jogadores"] = "Número de jogadores entre 1 e 99."
	}
	if j.JogadoresMax != nil && (*j.JogadoresMax < 1 || *j.JogadoresMax > 99) {
		e["jogadores"] = "Número de jogadores entre 1 e 99."
	}
	if j.JogadoresMin != nil && j.JogadoresMax != nil && *j.JogadoresMax < *j.JogadoresMin {
		e["jogadores"] = "O máximo de jogadores não pode ser menor que o mínimo."
	}
	if j.DuracaoMinutos != nil && (*j.DuracaoMinutos < 1 || *j.DuracaoMinutos > 1440) {
		e["duracao_minutos"] = "Duração em minutos (entre 1 e 1440)."
	}
	if j.IdadeMinima != nil && (*j.IdadeMinima < 0 || *j.IdadeMinima > 99) {
		e["idade_minima"] = "Idade mínima entre 0 e 99."
	}

	if j.CapaURL != "" && !strings.HasPrefix(j.CapaURL, "https://") {
		e["capa_url"] = "O endereço da foto deve começar com https://"
	}
	if j.CapaURL != "" && j.CapaAlt == "" {
		e["capa_alt"] = "Descreva a foto (importante para acessibilidade)."
	}
	if j.Status == "publicado" && j.CapaURL == "" {
		e["capa_url"] = "Para publicar, o jogo precisa de uma foto de capa."
	}
	return e
}
