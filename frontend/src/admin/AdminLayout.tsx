import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import Logo from '../components/Logo'
import { useAdminAuth } from './auth'

// Layout das páginas protegidas: exige login.
export default function AdminLayout() {
  const { estado, sair } = useAdminAuth()
  const location = useLocation()

  if (estado.status === 'carregando') {
    return <p className="adm-carregando">Carregando…</p>
  }
  if (estado.status === 'anonimo') {
    return <Navigate to="/admin" replace state={{ de: location.pathname + location.search }} />
  }

  return (
    <>
      <a className="skip-link" href="#adm-conteudo">
        Pular para o conteúdo
      </a>
      <header className="adm-header">
        <div className="adm-header-inner">
          <Link to="/painel" className="adm-logo" aria-label="Painel Duas Irmãs">
            <Logo tom="claro" />
            <span className="adm-logo-tag">Painel</span>
          </Link>

          <nav aria-label="Painel" className="adm-nav">
            <NavLink
              to="/painel"
              end
              className={({ isActive }) => (isActive || location.pathname.startsWith('/painel/pedido/') ? 'active' : '')}
            >
              Pedidos
            </NavLink>
            <NavLink
              to="/painel/jogos"
              className={({ isActive }) =>
                isActive || /^\/painel\/jogo\/(?!novo$)[^/]+$/.test(location.pathname) ? 'active' : ''
              }
            >
              Jogos
            </NavLink>
            <NavLink to="/painel/jogo/novo" end>
              Novo jogo
            </NavLink>
            <a href="/" target="_blank" rel="noopener">
              Ver loja
            </a>
          </nav>

          <div className="adm-usuario">
            <span>{estado.usuario.nome}</span>
            <button type="button" className="adm-sair" onClick={sair}>
              Sair
            </button>
          </div>
        </div>
      </header>

      <main id="adm-conteudo" className="adm-main">
        <Outlet />
      </main>
    </>
  )
}
