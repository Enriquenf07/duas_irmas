import Logo from './Logo'
import { instagramHref, useContato, whatsappHref } from '../lib/contato'
import { formatarTelefone } from '../lib/format'
import './Footer.css'

export default function Footer() {
  const c = useContato()
  const temContato = Boolean(c.whatsapp || c.email_contato || c.instagram)

  return (
    <footer className="footer" id="contato">
      <div className="container footer-grid">
        <div className="footer-marca">
          <Logo tom="claro" />
          <p className="footer-conceito">Jogos escolhidos a dedo para reunir quem você gosta em volta da mesa.</p>
        </div>

        <div>
          <h2 className="footer-titulo">Fale com a gente</h2>
          {temContato ? (
            <ul className="footer-contatos">
              {c.whatsapp && (
                <li>
                  <span className="footer-rotulo">WhatsApp</span>
                  <a href={whatsappHref(c.whatsapp)} target="_blank" rel="noopener noreferrer">
                    {formatarTelefone(c.whatsapp)}
                  </a>
                </li>
              )}
              {c.email_contato && (
                <li>
                  <span className="footer-rotulo">E-mail</span>
                  <a href={`mailto:${c.email_contato}`}>{c.email_contato}</a>
                </li>
              )}
              {c.instagram && (
                <li>
                  <span className="footer-rotulo">Instagram</span>
                  <a href={instagramHref(c.instagram)} target="_blank" rel="noopener noreferrer">
                    @{c.instagram.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '')}
                  </a>
                </li>
              )}
            </ul>
          ) : (
            <p className="footer-texto">Nossos canais de atendimento estarão aqui em breve.</p>
          )}
        </div>

        <div>
          <h2 className="footer-titulo">Como funciona</h2>
          <p className="footer-texto">
            Você monta o carrinho e fecha o pedido; os jogos ficam reservados. A gente chama no WhatsApp
            para combinar pagamento por Pix e entrega ou retirada.
          </p>
        </div>
      </div>

      <div className="container footer-base">
        <p>© {new Date().getFullYear()} Duas Irmãs Jogos. Todos os direitos reservados.</p>
      </div>
    </footer>
  )
}
