package clientes

import (
	"fmt"
	"html"

	"duas-irmas/backend/internal/email"
)

// emailLinkAcesso monta o e-mail com o link mágico, na identidade da marca.
func emailLinkAcesso(para, link string) email.Mensagem {
	minutos := int(LinkDuracao.Minutes())
	l := html.EscapeString(link)

	corpo := email.Layout(fmt.Sprintf(`
      <h1 style="margin:0 0 16px;font-family:'Trebuchet MS',Arial,sans-serif;font-size:26px;color:%[3]s;">Seu acesso à Duas Irmãs</h1>
      <p style="margin:0 0 28px;">Clique no botão abaixo para entrar na sua conta. Não é preciso senha.</p>
      %[4]s
      <p style="margin:28px 0 0;font-size:15px;color:%[5]s;">O link vale por %[2]d minutos e só pode ser usado uma vez.</p>
      <p style="margin:16px 0 0;font-size:15px;color:%[5]s;">Se o botão não funcionar, copie e cole este endereço no navegador:<br>
        <a href="%[1]s" style="color:%[6]s;word-break:break-all;">%[1]s</a></p>
      <p style="margin:28px 0 0;padding-top:20px;border-top:1px solid %[7]s;font-size:14px;color:%[5]s;">Não pediu este acesso? Pode ignorar este e-mail com tranquilidade: ninguém entra na sua conta sem clicar no link.</p>`,
		l, minutos, email.CorTinta, email.Botao(l, "Entrar na minha conta"), email.CorSuave, email.CorPrimaria, email.CorBorda))

	texto := fmt.Sprintf(`Seu acesso à Duas Irmãs Jogos

Abra o link abaixo para entrar na sua conta (não é preciso senha):

%s

O link vale por %d minutos e só pode ser usado uma vez.

Não pediu este acesso? Pode ignorar este e-mail: ninguém entra na sua conta sem clicar no link.`, link, minutos)

	return email.Mensagem{
		Para:    para,
		Assunto: "Seu link de acesso — Duas Irmãs Jogos",
		HTML:    corpo,
		Texto:   texto,
	}
}
