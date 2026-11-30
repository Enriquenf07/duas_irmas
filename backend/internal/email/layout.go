package email

import "fmt"

// Cores da marca Duas Irmãs Jogos (iguais às do site).
const (
	CorTinta    = "#2B2140"
	CorPrimaria = "#C2410C"
	CorFundo    = "#FBF6EC"
	CorBorda    = "#EADFC8"
	CorSuave    = "#5A5368"
)

// Layout envolve o conteúdo no modelo de e-mail da loja. conteudo já deve vir
// com o texto escapado. HTML com estilos inline e tabelas: é o que funciona em
// Gmail, Outlook e celulares.
func Layout(conteudo string) string {
	return fmt.Sprintf(`<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background:%[1]s;">
<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="background:%[1]s;padding:40px 16px;">
<tr><td align="center">
  <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:16px;overflow:hidden;border:2px solid %[2]s;">
    <tr><td style="background:%[2]s;padding:24px 32px;">
      <span style="font-family:'Trebuchet MS',Arial,sans-serif;font-size:24px;font-weight:bold;color:%[1]s;">Duas Irmãs</span>
      <span style="font-family:Arial,sans-serif;font-size:11px;letter-spacing:3px;color:#F2B33D;text-transform:uppercase;">&nbsp;jogos de mesa</span>
    </td></tr>
    <tr><td style="padding:32px;font-family:Arial,Helvetica,sans-serif;color:%[2]s;font-size:16px;line-height:1.6;">
%[3]s
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`, CorFundo, CorTinta, conteudo)
}

// Botao devolve um botão de link (url já escapada).
func Botao(url, rotulo string) string {
	return fmt.Sprintf(`<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:%s;">
        <a href="%s" style="display:inline-block;padding:14px 28px;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;color:#FFFFFF;text-decoration:none;">%s</a>
      </td></tr></table>`, CorPrimaria, url, rotulo)
}
