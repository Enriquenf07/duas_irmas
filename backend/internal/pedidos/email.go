package pedidos

import (
	"fmt"
	"html"
	"strings"

	"duas-irmas/backend/internal/email"
)

func reais(c int64) string {
	s := fmt.Sprintf("%d", c/100)
	// separador de milhar
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(r)
	}
	return fmt.Sprintf("R$ %s,%02d", b.String(), c%100)
}

func linhasItens(p Pedido) (htmlItens, textoItens string) {
	var h, t strings.Builder
	for _, it := range p.Itens {
		fmt.Fprintf(&h, `<tr><td style="padding:6px 0;">%d × %s</td><td align="right" style="padding:6px 0;white-space:nowrap;">%s</td></tr>`,
			it.Quantidade, html.EscapeString(it.Nome), reais(it.PrecoUnitCentavos*int64(it.Quantidade)))
		fmt.Fprintf(&t, "- %d × %s: %s\n", it.Quantidade, it.Nome, reais(it.PrecoUnitCentavos*int64(it.Quantidade)))
	}
	return h.String(), t.String()
}

func freteTexto(p Pedido) string {
	switch {
	case p.Entrega == "retirada":
		return "Retirada na loja (sem frete)"
	case p.FreteCentavos == nil:
		return "a combinar"
	default:
		return reais(*p.FreteCentavos)
	}
}

func emailConfirmacao(p Pedido, siteURL string) email.Mensagem {
	itensHTML, itensTexto := linhasItens(p)
	conta := html.EscapeString(siteURL + "/minha-conta")
	primeiroNome := strings.Fields(p.Nome + " ")[0]

	entrega := "Você escolheu <strong>retirar na loja</strong>. Avisaremos quando o pedido estiver separado."
	entregaTexto := "Você escolheu retirar na loja. Avisaremos quando o pedido estiver separado."
	if p.Entrega == "envio" {
		entrega = "Vamos calcular o frete para o seu CEP e mandar o valor junto com as opções de pagamento."
		entregaTexto = entrega
	}

	corpo := email.Layout(fmt.Sprintf(`
      <h1 style="margin:0 0 8px;font-family:'Trebuchet MS',Arial,sans-serif;font-size:26px;color:%[1]s;">Pedido recebido, %[2]s!</h1>
      <p style="margin:0 0 20px;color:%[3]s;">Código do pedido: <strong style="color:%[1]s;">%[4]s</strong></p>
      <p style="margin:0 0 20px;">Seus jogos já estão separados para você. Em breve entramos em contato pelo WhatsApp (%[5]s) para combinar o pagamento. %[6]s</p>
      <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-top:1px solid %[7]s;border-bottom:1px solid %[7]s;font-size:15px;">
        %[8]s
        <tr><td style="padding:6px 0;color:%[3]s;">Frete</td><td align="right" style="padding:6px 0;color:%[3]s;">%[9]s</td></tr>
        <tr><td style="padding:10px 0;font-weight:bold;">Total</td><td align="right" style="padding:10px 0;font-weight:bold;">%[10]s</td></tr>
      </table>
      %[11]s`,
		email.CorTinta, html.EscapeString(primeiroNome), email.CorSuave, p.Codigo, formatarTelefone(p.Telefone),
		entrega, email.CorBorda, itensHTML, freteTexto(p), totalTexto(p), email.Botao(conta, "Acompanhar meu pedido")))

	texto := fmt.Sprintf(`Pedido recebido, %s!

Código do pedido: %s

Seus jogos já estão separados para você. Em breve entramos em contato pelo WhatsApp (%s) para combinar o pagamento. %s

%sFrete: %s
Total: %s

Acompanhe em: %s`, primeiroNome, p.Codigo, formatarTelefone(p.Telefone), entregaTexto, itensTexto,
		freteTexto(p), totalTexto(p), siteURL+"/minha-conta")

	return email.Mensagem{
		Para:    p.Email,
		Assunto: "Recebemos seu pedido " + p.Codigo + " — Duas Irmãs Jogos",
		HTML:    corpo,
		Texto:   texto,
	}
}

func emailAvisoEquipe(p Pedido, para, siteURL string) email.Mensagem {
	itensHTML, itensTexto := linhasItens(p)
	link := siteURL + "/painel/pedido/" + p.ID
	corpo := email.Layout(fmt.Sprintf(`
      <h1 style="margin:0 0 12px;font-family:'Trebuchet MS',Arial,sans-serif;font-size:24px;color:%[1]s;">Pedido novo: %[2]s</h1>
      <p style="margin:0 0 16px;">%[3]s · WhatsApp %[4]s · %[5]s</p>
      <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;font-size:15px;">%[6]s
        <tr><td style="padding:10px 0;font-weight:bold;">Subtotal</td><td align="right" style="padding:10px 0;font-weight:bold;">%[7]s</td></tr>
      </table>
      %[8]s`, email.CorTinta, p.Codigo, html.EscapeString(p.Nome), formatarTelefone(p.Telefone),
		map[string]string{"retirada": "retirada na loja", "envio": "envio (calcular frete)"}[p.Entrega],
		itensHTML, reais(p.SubtotalCentavos), email.Botao(html.EscapeString(link), "Abrir no painel")))

	return email.Mensagem{
		Para:    para,
		Assunto: "Pedido novo " + p.Codigo + " — " + p.Nome,
		HTML:    corpo,
		Texto: fmt.Sprintf("Pedido novo %s\n%s · WhatsApp %s · %s\n\n%sSubtotal: %s\n\n%s",
			p.Codigo, p.Nome, formatarTelefone(p.Telefone), p.Entrega, itensTexto, reais(p.SubtotalCentavos), link),
	}
}

func totalTexto(p Pedido) string {
	if p.Entrega == "envio" && p.FreteCentavos == nil {
		return reais(p.TotalCentavos) + " + frete"
	}
	return reais(p.TotalCentavos)
}

func formatarTelefone(d string) string {
	switch len(d) {
	case 11:
		return fmt.Sprintf("(%s) %s-%s", d[:2], d[2:7], d[7:])
	case 10:
		return fmt.Sprintf("(%s) %s-%s", d[:2], d[2:6], d[6:])
	}
	return d
}
