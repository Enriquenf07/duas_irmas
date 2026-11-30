import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import { formatarPreco } from '../lib/format'
import { useAdminAuth } from './auth'

type Jogo = {
  id: string
  nome: string
  slug: string
  categoria: string | null
  preco_centavos: number
  estoque: number
  destaque: boolean
  status: 'rascunho' | 'publicado'
  atualizado_em: string
}

export default function ListaJogos() {
  const { expirou } = useAdminAuth()
  const [jogos, setJogos] = useState<Jogo[] | null>(null)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [soSemEstoque, setSoSemEstoque] = useState(false)

  useEffect(() => {
    document.title = 'Jogos · Painel Duas Irmãs'
    api<{ jogos: Jogo[] }>('/api/v1/admin/jogos')
      .then((r) => setJogos(r.jogos))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) expirou()
        else setErro('Não foi possível carregar os jogos.')
      })
  }, [expirou])

  const filtrados = useMemo(() => {
    if (!jogos) return null
    const termo = busca.trim().toLowerCase()
    return jogos.filter(
      (j) =>
        (!termo || `${j.nome} ${j.categoria ?? ''}`.toLowerCase().includes(termo)) &&
        (!soSemEstoque || j.estoque <= 3),
    )
  }, [jogos, busca, soSemEstoque])

  const acabando = jogos?.filter((j) => j.status === 'publicado' && j.estoque <= 3).length ?? 0

  return (
    <section className="adm-pagina adm-pagina-larga">
      <header className="adm-pagina-cabecalho adm-cabecalho-acoes">
        <div>
          <h1>Jogos</h1>
          <p>
            Clique em um jogo para editar preço, estoque e descrição.
            {acabando > 0 && ` ${acabando} ${acabando === 1 ? 'jogo publicado está' : 'jogos publicados estão'} com 3 unidades ou menos.`}
          </p>
        </div>
        <Link className="btn btn-primario" to="/painel/jogo/novo">
          + Novo jogo
        </Link>
      </header>

      {erro && (
        <p className="adm-alerta adm-alerta-erro" role="alert">
          {erro}
        </p>
      )}

      {!jogos && !erro && <p className="adm-carregando">Carregando…</p>}

      {jogos && jogos.length === 0 && (
        <div className="adm-alerta">
          <p>Nenhum jogo cadastrado ainda.</p>
          <Link className="btn btn-primario" to="/painel/jogo/novo">
            Cadastrar o primeiro jogo
          </Link>
        </div>
      )}

      {jogos && jogos.length > 0 && (
        <>
          <div className="adm-filtros">
            <div className="adm-campo adm-busca" style={{ marginBottom: 0 }}>
              <label htmlFor="busca">Buscar jogo</label>
              <input
                id="busca"
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Nome ou categoria"
              />
            </div>
            <button
              type="button"
              aria-pressed={soSemEstoque}
              onClick={() => setSoSemEstoque((v) => !v)}
              style={{ alignSelf: 'end' }}
            >
              Estoque baixo (≤ 3)
            </button>
          </div>

          <ul className="adm-lista adm-lista-clicavel">
            {filtrados?.map((j) => (
              <li key={j.id}>
                <div>
                  <Link to={`/painel/jogo/${j.id}`} className="adm-lista-titulo">
                    {j.nome}
                    {j.destaque && ' ★'}
                  </Link>
                  <span>
                    {j.categoria ?? 'Sem categoria'} · {formatarPreco(j.preco_centavos)} ·{' '}
                    <span
                      className={j.estoque === 0 ? 'adm-estoque-zero' : j.estoque <= 3 ? 'adm-estoque-baixo' : undefined}
                    >
                      {j.estoque === 0 ? 'sem estoque' : `${j.estoque} em estoque`}
                    </span>
                  </span>
                </div>
                <span className={`adm-selo adm-selo-${j.status}`}>
                  {j.status === 'publicado' ? 'Publicado' : 'Rascunho'}
                </span>
                <Link to={`/painel/jogo/${j.id}`} aria-hidden="true" tabIndex={-1}>
                  Editar
                </Link>
              </li>
            ))}
          </ul>
          {filtrados?.length === 0 && <p className="adm-dica">Nenhum jogo encontrado.</p>}
        </>
      )}
    </section>
  )
}
