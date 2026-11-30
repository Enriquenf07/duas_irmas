import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import { whatsappHref } from '../lib/contato'
import { formatarData, formatarPreco, formatarTelefone } from '../lib/format'
import { rotuloStatus, type Pedido, type StatusPedido } from '../lib/tipos'
import { useAdminAuth } from './auth'
import Campo from './Campo'
import { formatarCentavos, parsePreco } from './util'

const ordemStatus: StatusPedido[] = ['aguardando_pagamento', 'pago', 'enviado', 'entregue', 'cancelado']

export default function DetalhePedido() {
  const { id = '' } = useParams()
  const { expirou } = useAdminAuth()
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const [naoEncontrado, setNaoEncontrado] = useState(false)
  const [status, setStatus] = useState<StatusPedido>('aguardando_pagamento')
  const [frete, setFrete] = useState('')
  const [erros, setErros] = useState<Record<string, string>>({})
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [salvando, setSalvando] = useState(false)
  const topo = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    api<Pedido>(`/api/v1/admin/pedidos/${id}`)
      .then((p) => {
        setPedido(p)
        setStatus(p.status)
        setFrete(p.frete_centavos != null && p.entrega === 'envio' ? formatarCentavos(p.frete_centavos) : '')
        document.title = `${p.codigo} · Painel Duas Irmãs`
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) expirou()
        else setNaoEncontrado(true)
      })
  }, [id, expirou])

  if (naoEncontrado) {
    return (
      <section className="adm-pagina">
        <div className="adm-alerta">
          <p>Pedido não encontrado.</p>
          <Link className="btn btn-primario" to="/painel">
            Ver pedidos
          </Link>
        </div>
      </section>
    )
  }
  if (!pedido) return <p className="adm-carregando">Carregando pedido…</p>

  const p = pedido
  const cancelado = p.status === 'cancelado'

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErros({})
    setAviso(null)

    let freteCentavos: number | null = p.entrega === 'retirada' ? 0 : null
    if (p.entrega === 'envio' && frete.trim()) {
      freteCentavos = parsePreco(frete)
      if (freteCentavos == null) {
        setErros({ frete_centavos: 'Valor inválido. Ex.: 25,90' })
        return
      }
    }
    if (
      status === 'cancelado' &&
      !cancelado &&
      !window.confirm(`Cancelar o pedido ${p.codigo}? Os jogos voltam ao estoque e isso não pode ser desfeito.`)
    ) {
      return
    }

    setSalvando(true)
    try {
      await api(`/api/v1/admin/pedidos/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status, frete_centavos: freteCentavos }),
      })
      const atualizado = await api<Pedido>(`/api/v1/admin/pedidos/${id}`)
      setPedido(atualizado)
      setAviso({
        tipo: 'ok',
        texto: status === 'cancelado' && !cancelado ? 'Pedido cancelado. Os jogos voltaram ao estoque.' : 'Pedido atualizado.',
      })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return expirou()
      if (err instanceof ApiError && err.status === 422) setErros(err.campos)
      else setAviso({ tipo: 'erro', texto: err instanceof ApiError ? err.message : 'Não foi possível salvar.' })
    } finally {
      setSalvando(false)
      topo.current?.focus()
    }
  }

  const primeiroNome = p.nome.split(' ')[0]
  const mensagem = `Oi, ${primeiroNome}! Aqui é da Duas Irmãs Jogos, sobre o seu pedido ${p.codigo}.`
  const endereco = [
    [p.logradouro, p.numero].filter(Boolean).join(', '),
    p.complemento,
    p.bairro,
    [p.cidade, p.uf].filter(Boolean).join(' - '),
    p.cep && `CEP ${p.cep.slice(0, 5)}-${p.cep.slice(5)}`,
  ].filter(Boolean)

  return (
    <section className="adm-pagina adm-pagina-larga">
      <header className="adm-pagina-cabecalho">
        <Link className="adm-voltar" to="/painel">
          ← Pedidos
        </Link>
        <h1 ref={topo} tabIndex={-1}>
          Pedido {p.codigo}
        </h1>
        <p>
          Feito em {formatarData(p.criado_em)} · <span className={`status status-${p.status}`}>{rotuloStatus[p.status]}</span>
        </p>
      </header>

      {aviso && (
        <p className={`adm-alerta ${aviso.tipo === 'ok' ? 'adm-alerta-ok' : 'adm-alerta-erro'}`} role={aviso.tipo === 'ok' ? 'status' : 'alert'}>
          {aviso.texto}
        </p>
      )}

      <div className="adm-pedido-grade">
        <div className="adm-form">
          <section className="adm-bloco" aria-labelledby="itens-titulo">
            <h2 id="itens-titulo">Itens</h2>
            <table className="adm-itens">
              <thead>
                <tr>
                  <th scope="col">Jogo</th>
                  <th scope="col" className="num">
                    Qtd.
                  </th>
                  <th scope="col" className="num">
                    Valor
                  </th>
                </tr>
              </thead>
              <tbody>
                {p.itens.map((i) => (
                  <tr key={i.slug}>
                    <td>{i.nome}</td>
                    <td className="num">{i.quantidade}</td>
                    <td className="num">{formatarPreco(i.preco_unit_centavos * i.quantidade)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Subtotal</td>
                  <td className="num">{formatarPreco(p.subtotal_centavos)}</td>
                </tr>
                <tr>
                  <td colSpan={2}>Frete</td>
                  <td className="num">
                    {p.entrega === 'retirada'
                      ? 'Retirada'
                      : p.frete_centavos == null
                        ? 'A definir'
                        : formatarPreco(p.frete_centavos)}
                  </td>
                </tr>
                <tr>
                  <td colSpan={2}>Total</td>
                  <td className="num">{formatarPreco(p.total_centavos)}</td>
                </tr>
              </tfoot>
            </table>
          </section>

          <form className="adm-bloco" onSubmit={salvar} noValidate>
            <h2>Andamento</h2>
            {cancelado ? (
              <p className="adm-dica">
                Este pedido foi cancelado e os jogos voltaram ao estoque. Ele não pode ser reaberto.
              </p>
            ) : (
              <>
                <Campo rotulo="Status" erro={erros.status}>
                  <select value={status} onChange={(e) => setStatus(e.target.value as StatusPedido)}>
                    {ordemStatus.map((s) => (
                      <option key={s} value={s}>
                        {rotuloStatus[s]}
                      </option>
                    ))}
                  </select>
                </Campo>
                {p.entrega === 'envio' && (
                  <Campo
                    rotulo="Frete (R$)"
                    opcional
                    dica="Deixe em branco enquanto o frete não estiver combinado."
                    erro={erros.frete_centavos}
                  >
                    <input inputMode="decimal" value={frete} onChange={(e) => setFrete(e.target.value)} placeholder="25,90" />
                  </Campo>
                )}
                <div className="adm-rodape-form">
                  <button type="submit" className="btn btn-primario" disabled={salvando}>
                    {salvando ? 'Salvando…' : 'Salvar'}
                  </button>
                </div>
              </>
            )}
          </form>
        </div>

        <aside className="adm-bloco" aria-labelledby="cliente-titulo">
          <h2 id="cliente-titulo">Cliente</h2>
          <dl className="adm-dados">
            <div>
              <dt>Nome</dt>
              <dd>{p.nome}</dd>
            </div>
            <div>
              <dt>WhatsApp</dt>
              <dd>
                <a href={whatsappHref('55' + p.telefone, mensagem)} target="_blank" rel="noopener noreferrer">
                  {formatarTelefone(p.telefone)}
                </a>
              </dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd>
                <a href={`mailto:${p.email}`}>{p.email}</a>
              </dd>
            </div>
            <div>
              <dt>Entrega</dt>
              <dd>
                {p.entrega === 'retirada'
                  ? 'Retirada com a equipe'
                  : endereco.map((l) => (
                      <span key={l} style={{ display: 'block' }}>
                        {l}
                      </span>
                    ))}
              </dd>
            </div>
            {p.observacoes && (
              <div>
                <dt>Observações</dt>
                <dd style={{ whiteSpace: 'pre-line' }}>{p.observacoes}</dd>
              </div>
            )}
          </dl>
        </aside>
      </div>
    </section>
  )
}
