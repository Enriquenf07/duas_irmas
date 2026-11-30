import { lazy, Suspense, useEffect } from 'react'
import { Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { ContatoProvider } from './lib/contato'
import { CarrinhoProvider } from './lib/carrinho'
import Header from './components/Header'
import Footer from './components/Footer'
import Home from './pages/Home'
import Jogos from './pages/Jogos'
import Jogo from './pages/Jogo'
import Carrinho from './pages/Carrinho'
import Finalizar from './pages/Finalizar'
import Entrar from './pages/Entrar'
import VerificarLink from './pages/VerificarLink'
import MinhaConta from './pages/MinhaConta'
import NotFound from './pages/NotFound'

// Painel: carregado só quando alguém acessa /admin ou /painel,
// para não pesar no site público.
const AdminShell = lazy(() => import('./admin/AdminShell'))
const AdminLayout = lazy(() => import('./admin/AdminLayout'))
const LoginPage = lazy(() => import('./admin/LoginPage'))
const ListaPedidos = lazy(() => import('./admin/ListaPedidos'))
const DetalhePedido = lazy(() => import('./admin/DetalhePedido'))
const ListaJogos = lazy(() => import('./admin/ListaJogos'))
const CadastroJogo = lazy(() => import('./admin/CadastroJogo'))

function SiteLayout() {
  const { pathname, hash } = useLocation()

  // ao trocar de página, volta ao topo (exceto quando o link aponta para uma seção, ex.: /#contato)
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0)
  }, [pathname, hash])

  return (
    <ContatoProvider>
      <a className="skip-link" href="#conteudo">
        Pular para o conteúdo
      </a>
      <Header />
      <main id="conteudo">
        <Outlet />
      </main>
      <Footer />
    </ContatoProvider>
  )
}

function App() {
  return (
    <CarrinhoProvider>
      <Routes>
        <Route element={<SiteLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/jogos" element={<Jogos />} />
          <Route path="/jogos/:slug" element={<Jogo />} />
          <Route path="/carrinho" element={<Carrinho />} />
          <Route path="/finalizar" element={<Finalizar />} />
          <Route path="/entrar" element={<Entrar />} />
          <Route path="/entrar/verificar" element={<VerificarLink />} />
          <Route path="/minha-conta" element={<MinhaConta />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route
          element={
            <Suspense fallback={null}>
              <AdminShell />
            </Suspense>
          }
        >
          <Route path="/admin" element={<LoginPage />} />
          <Route element={<AdminLayout />}>
            <Route path="/painel" element={<ListaPedidos />} />
            <Route path="/painel/pedido/:id" element={<DetalhePedido />} />
            <Route path="/painel/jogos" element={<ListaJogos />} />
            <Route path="/painel/jogo/novo" element={<CadastroJogo key="novo" />} />
            <Route path="/painel/jogo/:id" element={<CadastroJogo key="editar" />} />
          </Route>
        </Route>
      </Routes>
    </CarrinhoProvider>
  )
}

export default App
