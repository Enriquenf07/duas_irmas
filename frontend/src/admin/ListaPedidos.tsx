import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import { formatarData, formatarPreco } from '../lib/format'
import { rotuloStatus, type StatusPedido } from '../lib/tipos'
import { useAdminAuth } from './auth'

type Resumo = {
  id: string
  codigo: string
  status: StatusPedido
  nome: string
  entrega: 'retirada' | 'envio'
  unidades: number
  total_centavos: number
  frete_definido: boolean
  criado_em: string
}

const filtros: { valor: '' | StatusPedido; rotulo: string }[] = [
  { valor: 'aguardando_pagamento', rotulo: 'Aguardando pagamento' },
  { valor: 'pago', rotulo: 'Pagos (separar/enviar)' },
  { valor: 'enviado', rotulo: 'Enviados' },
  { valor: 'entregue', rotulo: 'Entregues' },
  { valor: 'cancelado', rotulo: 'Cancelados' },
  { valor: '', rotulo: 'Todos' },
]

export default function ListaPedidos() {
  const { expirou } = useAdminAuth()
  const [params, setParams] = useSearchParams()
  const status = (params.get('status') ?? 'aguardando_pagamento') as '' | StatusPedido
  const [pedidos, setPedidos] = useState<Resumo[] | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    document.title = 'Pedidos · Painel Duas Irmãs'
    setPedidos(null)
    setErro('')
    api<{ pedidos: Resumo[] }>(`/api/v1/admin/pedidos?status=${status}`)
      .then((r) => setPedidos(r.pedidos))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) expirou()
        else setErro('Não foi possível carregar os pedidos.')
      })
  }, [status, expirou])

  return (
    <section className="adm-pagina adm-pagina-larga">
      <header className="adm-pagina-cabecalho">
        <h1>Pedidos</h1>
        <p>Pedidos novos chegam como “Aguardando pagamento”, com os jogos já reservados no estoque.</p>
      </header>

      <div className="adm-filtros" role="group" aria-label="Filtrar por status">
        {filtros.map((f) => (
          <button
            key={f.valor || 'todos'}
            type="button"
            aria-pressed={status === f.valor}
            onClick={() => setParams({ status: f.valor }, { replace: true })}
          >
            {f.rotulo}
          </button>
        ))}
      </div>

      {erro && (
        <p className="adm-alerta adm-alerta-erro" role="alert">
          {erro}
        </p>
      )}
      {!pedidos && !erro && <p className="adm-carregando">Carregando…</p>}

      {pedidos && pedidos.length === 0 && (
        <div className="adm-alerta">
          <p>Nenhum pedido {status ? `com status “${rotuloStatus[status].toLowerCase()}”` : 'ainda'}.</p>
        </div>
      )}

      {pedidos && pedidos.length > 0 && (
        <ul className="adm-lista adm-lista-clicavel">
          {pedidos.map((p) => (
            <li key={p.id}>
              <div>
                <Link to={`/painel/pedido/${p.id}`} className="adm-lista-titulo">
                  {p.codigo} · {p.nome}
                </Link>
                <span>
                  {formatarData(p.criado_em)} · {p.unidades} {p.unidades === 1 ? 'item' : 'itens'} ·{' '}
                  {formatarPreco(p.total_centavos)}
                  {p.entrega === 'envio' && !p.frete_definido ? ' + frete a definir' : ''} ·{' '}
                  {p.entrega === 'retirada' ? 'retirada' : 'envio'}
                </span>
              </div>
              <span className={`status status-${p.status}`}>{rotuloStatus[p.status]}</span>
              <Link to={`/painel/pedido/${p.id}`} aria-hidden="true" tabIndex={-1}>
                Abrir
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
