import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { api, ApiError, post } from '../lib/api'
import { formatarData, formatarPreco } from '../lib/format'
import { rotuloStatus, type Pedido } from '../lib/tipos'
import './Conta.css'

type Cliente = { id: string; nome: string; email: string }

type Estado =
  | { tipo: 'carregando' }
  | { tipo: 'anonimo' }
  | { tipo: 'erro' }
  | { tipo: 'ok'; cliente: Cliente; pedidos: Pedido[] | null }

export default function MinhaConta() {
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' })

  useEffect(() => {
    document.title = 'Minha conta · Duas Irmãs Jogos'
    api<{ cliente: Cliente }>('/api/v1/cliente/me')
      .then((r) => {
        setEstado({ tipo: 'ok', cliente: r.cliente, pedidos: null })
        return api<{ pedidos: Pedido[] }>('/api/v1/cliente/pedidos')
          .then((p) => setEstado({ tipo: 'ok', cliente: r.cliente, pedidos: p.pedidos }))
          .catch(() => setEstado({ tipo: 'ok', cliente: r.cliente, pedidos: [] }))
      })
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? { tipo: 'anonimo' } : { tipo: 'erro' }))
  }, [])

  async function sair() {
    await post('/api/v1/cliente/logout').catch(() => undefined)
    setEstado({ tipo: 'anonimo' })
  }

  if (estado.tipo === 'anonimo') return <Navigate to="/entrar" replace />

  if (estado.tipo === 'carregando') {
    return (
      <section className="conta">
        <p className="conta-carregando">Carregando…</p>
      </section>
    )
  }

  if (estado.tipo === 'erro') {
    return (
      <section className="conta">
        <div className="conta-card" role="alert">
          <h1>Não foi possível carregar sua conta</h1>
          <p>Tente novamente em instantes.</p>
          <button type="button" className="btn btn-primario conta-btn" onClick={() => location.reload()}>
            Tentar de novo
          </button>
        </div>
      </section>
    )
  }

  const { cliente, pedidos } = estado
  const primeiroNome = cliente.nome.split(' ')[0]

  return (
    <section className="conta conta-larga">
      <header className="conta-cabecalho">
        <div>
          <p className="eyebrow">Minha conta</p>
          <h1>Olá, {primeiroNome}</h1>
        </div>
        <button type="button" className="btn btn-contorno-escuro" onClick={sair}>
          Sair
        </button>
      </header>

      <div className="conta-grade">
        <section className="conta-card conta-bloco" aria-labelledby="pedidos-titulo">
          <h2 id="pedidos-titulo">Meus pedidos</h2>
          {pedidos === null && <p className="conta-carregando">Carregando pedidos…</p>}
          {pedidos?.length === 0 && (
            <>
              <p>Você ainda não fez nenhum pedido. Quando fizer, ele aparece aqui com o andamento.</p>
              <Link className="btn btn-primario" to="/jogos">
                Ver os jogos
              </Link>
            </>
          )}
          {pedidos && pedidos.length > 0 && (
            <ul className="conta-pedidos">
              {pedidos.map((p) => (
                <li key={p.id} className="conta-pedido">
                  <div className="conta-pedido-topo">
                    <strong>{p.codigo}</strong>
                    <span className={`status status-${p.status}`}>{rotuloStatus[p.status]}</span>
                  </div>
                  <p className="conta-pedido-data">
                    {formatarData(p.criado_em)} · {p.entrega === 'retirada' ? 'Retirada' : 'Envio'}
                  </p>
                  <ul className="conta-pedido-itens">
                    {p.itens.map((i) => (
                      <li key={i.slug}>
                        {i.quantidade} × <Link to={`/jogos/${i.slug}`}>{i.nome}</Link>
                      </li>
                    ))}
                  </ul>
                  <p className="conta-pedido-total">
                    Total: <strong>{formatarPreco(p.total_centavos)}</strong>
                    {p.entrega === 'envio' && p.frete_centavos == null && ' + frete a combinar'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="conta-card conta-bloco" aria-labelledby="dados-titulo">
          <h2 id="dados-titulo">Meus dados</h2>
          <dl className="conta-dados">
            <div>
              <dt>Nome</dt>
              <dd>{cliente.nome}</dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd>{cliente.email}</dd>
            </div>
          </dl>
        </section>
      </div>
    </section>
  )
}
