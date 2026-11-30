// Package pedidos cuida do carrinho fechado: criação do pedido com baixa de
// estoque, "meus pedidos" do cliente e o acompanhamento pela equipe no painel.
package pedidos

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

const (
	MaxItens      = 30 // jogos diferentes por pedido
	MaxQuantidade = 20 // unidades do mesmo jogo
)

// Erros de validação: campo -> mensagem.
type Erros map[string]string

type ItemPedido struct {
	Slug       string `json:"slug"`
	Quantidade int    `json:"quantidade"`
}

type NovoPedido struct {
	Nome           string       `json:"nome"`
	Telefone       string       `json:"telefone"`
	Entrega        string       `json:"entrega"` // retirada | envio
	Cep            string       `json:"cep"`
	Logradouro     string       `json:"logradouro"`
	Numero         string       `json:"numero"`
	Complemento    string       `json:"complemento"`
	Bairro         string       `json:"bairro"`
	Cidade         string       `json:"cidade"`
	UF             string       `json:"uf"`
	Observacoes    string       `json:"observacoes"`
	Itens          []ItemPedido `json:"itens"`
	IdempotencyKey string       `json:"idempotency_key"`
}

var (
	naoDigito = regexp.MustCompile(`\D`)
	reChave   = regexp.MustCompile(`^[A-Za-z0-9-]{8,64}$`)
	ufs       = map[string]bool{
		"AC": true, "AL": true, "AP": true, "AM": true, "BA": true, "CE": true, "DF": true, "ES": true,
		"GO": true, "MA": true, "MT": true, "MS": true, "MG": true, "PA": true, "PB": true, "PR": true,
		"PE": true, "PI": true, "RJ": true, "RN": true, "RS": true, "RO": true, "RR": true, "SC": true,
		"SP": true, "SE": true, "TO": true,
	}
)

func espacos(s string) string { return strings.Join(strings.Fields(s), " ") }

// Normalizar limpa os campos e junta itens repetidos do mesmo jogo.
func (p *NovoPedido) Normalizar() {
	for _, c := range []*string{&p.Nome, &p.Logradouro, &p.Numero, &p.Complemento, &p.Bairro, &p.Cidade} {
		*c = espacos(*c)
	}
	p.Observacoes = strings.TrimSpace(p.Observacoes)
	p.Entrega = strings.TrimSpace(p.Entrega)
	p.UF = strings.ToUpper(strings.TrimSpace(p.UF))
	p.Cep = naoDigito.ReplaceAllString(p.Cep, "")
	p.IdempotencyKey = strings.TrimSpace(p.IdempotencyKey)

	tel := naoDigito.ReplaceAllString(p.Telefone, "")
	if (len(tel) == 12 || len(tel) == 13) && strings.HasPrefix(tel, "55") {
		tel = tel[2:]
	}
	p.Telefone = tel

	if p.Entrega == "retirada" {
		p.Cep, p.Logradouro, p.Numero, p.Complemento, p.Bairro, p.Cidade, p.UF = "", "", "", "", "", "", ""
	}

	pos := map[string]int{}
	itens := []ItemPedido{}
	for _, i := range p.Itens {
		i.Slug = strings.ToLower(strings.TrimSpace(i.Slug))
		if i.Slug == "" {
			continue
		}
		if k, ok := pos[i.Slug]; ok {
			itens[k].Quantidade += i.Quantidade
			continue
		}
		pos[i.Slug] = len(itens)
		itens = append(itens, i)
	}
	p.Itens = itens
}

func (p *NovoPedido) Validar() Erros {
	e := Erros{}
	if n := utf8.RuneCountInString(p.Nome); n < 2 || n > 100 {
		e["nome"] = "Informe seu nome."
	}
	if len(p.Telefone) < 10 || len(p.Telefone) > 11 {
		e["telefone"] = "Informe um telefone com DDD, como (11) 98765-4321."
	}
	switch p.Entrega {
	case "retirada":
	case "envio":
		if len(p.Cep) != 8 {
			e["cep"] = "Informe o CEP com 8 números."
		}
		if p.Logradouro == "" {
			e["logradouro"] = "Informe a rua."
		}
		if p.Numero == "" {
			e["numero"] = "Informe o número (ou “s/n”)."
		}
		if p.Bairro == "" {
			e["bairro"] = "Informe o bairro."
		}
		if p.Cidade == "" {
			e["cidade"] = "Informe a cidade."
		}
		if !ufs[p.UF] {
			e["uf"] = "Escolha o estado."
		}
	default:
		e["entrega"] = "Escolha retirar na loja ou receber em casa."
	}
	if utf8.RuneCountInString(p.Observacoes) > 1000 {
		e["observacoes"] = "As observações podem ter até 1000 caracteres."
	}

	switch {
	case len(p.Itens) == 0:
		e["itens"] = "Seu carrinho está vazio."
	case len(p.Itens) > MaxItens:
		e["itens"] = "São muitos jogos diferentes num pedido só. Fale com a gente para compras grandes."
	}
	for _, i := range p.Itens {
		if i.Quantidade < 1 || i.Quantidade > MaxQuantidade {
			e["itens"] = "A quantidade de cada jogo deve ser entre 1 e 20."
			break
		}
	}
	if p.IdempotencyKey != "" && !reChave.MatchString(p.IdempotencyKey) {
		p.IdempotencyKey = "" // chave estranha: ignora em vez de recusar o pedido
	}
	return e
}

// StatusValido diz se o status existe (o banco também confere).
func StatusValido(s string) bool {
	switch s {
	case "aguardando_pagamento", "pago", "enviado", "entregue", "cancelado":
		return true
	}
	return false
}
