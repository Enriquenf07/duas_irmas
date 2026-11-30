import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import Logo from './Logo'
import { useCarrinho } from '../lib/carrinho'
import './Header.css'

function IconeSacola() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M5 8h14l-1 12H6L5 8Zm4 0V6a3 3 0 0 1 6 0v2"
      />
    </svg>
  )
}

export default function Header() {
  const { pathname } = useLocation()
  const naHome = pathname === '/'
  const [aberto, setAberto] = useState(false)
  const { unidades } = useCarrinho()

  useEffect(() => setAberto(false), [pathname])

  useEffect(() => {
    if (!aberto) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [aberto])

  const href = (ancora: string) => (naHome ? `#${ancora}` : `/#${ancora}`)
  const fechar = () => setAberto(false)

  return (
    <header className="header">
      <div className="container header-inner">
        <Link to="/" className="header-logo" onClick={fechar}>
          <Logo tom="claro" />
        </Link>

        <nav id="menu-principal" className={`nav ${aberto ? 'nav-aberto' : ''}`} aria-label="Navegação principal">
          <ul>
            <li>
              <NavLink to="/jogos" onClick={fechar}>
                Jogos
              </NavLink>
            </li>
            <li>
              <a href={href('como-funciona')} onClick={fechar}>
                Como comprar
              </a>
            </li>
            <li>
              <a href={href('contato')} onClick={fechar}>
                Contato
              </a>
            </li>
            <li>
              <NavLink to="/minha-conta" onClick={fechar}>
                Minha conta
              </NavLink>
            </li>
          </ul>
        </nav>

        <div className="header-acoes">
          <Link to="/carrinho" className="header-carrinho" onClick={fechar}>
            <IconeSacola />
            <span className="sr-only">Carrinho, </span>
            <span className={`header-carrinho-qtd ${unidades ? '' : 'vazio'}`} aria-live="polite">
              {unidades}
              <span className="sr-only">{unidades === 1 ? ' item' : ' itens'}</span>
            </span>
          </Link>

          <button
            type="button"
            className="menu-botao"
            aria-expanded={aberto}
            aria-controls="menu-principal"
            onClick={() => setAberto((v) => !v)}
          >
            <span className={`menu-icone ${aberto ? 'aberto' : ''}`} aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="sr-only">{aberto ? 'Fechar menu' : 'Abrir menu'}</span>
          </button>
        </div>
      </div>
    </header>
  )
}
