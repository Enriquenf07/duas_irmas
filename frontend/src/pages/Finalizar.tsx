import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type FormEvent, type ReactElement } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { api, ApiError, post } from '../lib/api'
import { guardarVolta, useCarrinho } from '../lib/carrinho'
import { formatarPreco } from '../lib/format'
import type { Pedido } from '../lib/tipos'
import './Loja.css'

type Cliente = { id: string; nome: string; email: string }
type Indisponivel = { slug: string; nome: string; disponivel: number }

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR',
  'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO']

const inicial = {
  nome: '',
  telefone: '',
  entrega: '' as '' | 'retirada' | 'envio',
  cep: '',
  logradouro: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  uf: '',
  observacoes: '',
}

type Form = typeof inicial

function novaChave() {
  try {
    return crypto.randomUUID()
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  }
}

/** "01310100" → "01310-100" enquanto digita */
function mascaraCep(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 8)
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

/** "11987654321" → "(11) 98765-4321" enquanto digita */
function mascaraTelefone(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ''
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

function Campo(props: { rotulo: string; erro?: string; dica?: string; opcional?: boolean; children: ReactElement }) {
  const id = useId()
  const desc = [props.dica && `${id}-dica`, props.erro && `${id}-erro`].filter(Boolean).join(' ') || undefined
  const controle = isValidElement(props.children)
    ? cloneElement(props.children as ReactElement<Record<string, unknown>>, {
        id,
        'aria-describedby': desc,
        'aria-invalid': props.erro ? true : undefined,
      })
    : props.children
  return (
    <div className="campo">
      <label htmlFor={id}>
        {props.rotulo}
        {props.opcional && <span className="campo-opcional"> (opcional)</span>}
      </label>
      {controle}
      {props.dica && (
        <p id={`${id}-dica`} className="campo-dica">
          {props.dica}
        </p>
      )}
      {props.erro && (
        <p id={`${id}-erro`} className="campo-erro">
          {props.erro}
        </p>
      )}
    </div>
  )
}

export default function Finalizar() {
  const { itens, unidades, subtotal, definirQuantidade, remover, limpar } = useCarrinho()
  const [cliente, setCliente] = useState<Cliente | null | 'carregando' | 'anonimo'>('carregando')
  const [f, setF] = useState<Form>(inicial)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [erroGeral, setErroGeral] = useState('')
  const [indisponiveis, setIndisponiveis] = useState<Indisponivel[]>([])
  const [enviando, setEnviando] = useState(false)
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const chave = useRef(novaChave())
  const titulo = useRef<HTMLHeadingElement>(null)
  const alerta = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.title = 'Fechar pedido · Duas Irmãs Jogos'
    api<{ cliente: Cliente }>('/api/v1/cliente/me')
      .then((r) => {
        setCliente(r.cliente)
        setF((a) => ({ ...a, nome: a.nome || r.cliente.nome }))
      })
      .catch(() => setCliente('anonimo'))
  }, [])

  useEffect(() => {
    if (pedido) titulo.current?.focus()
  }, [pedido])

  useEffect(() => {
    if (erroGeral || indisponiveis.length) alerta.current?.focus()
  }, [erroGeral, indisponiveis])

  function set<K extends keyof Form>(campo: K, valor: Form[K]) {
    setF((a) => ({ ...a, [campo]: valor }))
    setErros((e) => {
      if (!(campo in e)) return e
      const n = { ...e }
      delete n[campo]
      return n
    })
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setErroGeral('')
    setIndisponiveis([])
    setErros({})
    setEnviando(true)
    try {
      const r = await post<{ pedido: Pedido }>('/api/v1/cliente/pedidos', {
        ...f,
        itens: itens.map((i) => ({ slug: i.slug, quantidade: i.quantidade })),
        idempotency_key: chave.current,
      })
      setPedido(r.pedido)
      limpar()
      window.scrollTo({ top: 0 })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setCliente('anonimo')
      } else if (err instanceof ApiError && err.status === 422) {
        setErros(err.campos)
        if (err.campos.itens) setErroGeral(err.campos.itens)
        requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      } else if (err instanceof ApiError && err.status === 409) {
        // ajusta o carrinho ao que realmente há em estoque
        const lista = (err.corpo.indisponiveis as Indisponivel[] | undefined) ?? []
        for (const i of lista) {
          if (i.disponivel > 0) definirQuantidade(i.slug, i.disponivel)
          else remover(i.slug)
        }
        setIndisponiveis(lista)
      } else {
        setErroGeral(err instanceof ApiError ? err.message : 'Não foi possível enviar o pedido. Tente novamente.')
      }
    } finally {
      setEnviando(false)
    }
  }

  // ---------- pedido feito ----------
  if (pedido) {
    return (
      <div className="container pagina-corpo">
        <section className="confirmado" role="status">
          <p className="eyebrow">Pedido recebido</p>
          <h1 ref={titulo} tabIndex={-1}>
            Oba! Seus jogos estão separados.
          </h1>
          <p className="confirmado-codigo">{pedido.codigo}</p>
          <p>
            Mandamos a confirmação para <strong>{pedido.email}</strong>. Em breve chamamos você no WhatsApp para
            combinar o pagamento por Pix
            {pedido.entrega === 'envio' ? ' e o frete para o seu endereço.' : ' e o melhor horário para retirar.'}
          </p>
          <div className="confirmado-acoes">
            <Link className="btn btn-primario" to="/minha-conta">
              Acompanhar meus pedidos
            </Link>
            <Link className="btn btn-contorno-escuro" to="/jogos">
              Continuar olhando
            </Link>
          </div>
        </section>
      </div>
    )
  }

  if (itens.length === 0 && indisponiveis.length === 0) return <Navigate to="/carrinho" replace />

  if (cliente === 'carregando') {
    return <div className="container pagina-corpo jogo-carregando" aria-busy="true" aria-label="Carregando" />
  }

  if (cliente === 'anonimo' || cliente === null) {
    return (
      <div className="container pagina-corpo">
        <div className="vazio">
          <p className="eyebrow">Quase lá</p>
          <h1>Entre para fechar o pedido</h1>
          <p>
            É rapidinho e sem senha: mandamos um link para o seu e-mail. Seu carrinho continua guardado neste
            aparelho.
          </p>
          <Link className="btn btn-primario" to="/entrar" onClick={() => guardarVolta('/finalizar')}>
            Entrar com meu e-mail
          </Link>
          <Link to="/carrinho">← Voltar ao carrinho</Link>
        </div>
      </div>
    )
  }

  return (
    <div>
      <header className="pagina-topo">
        <div className="container">
          <p className="eyebrow">Último passo</p>
          <h1>Fechar pedido</h1>
          <p>Você não paga nada agora. Os jogos ficam reservados e a gente combina o Pix pelo WhatsApp.</p>
        </div>
      </header>

      <div className="container pagina-corpo">
        {(erroGeral || indisponiveis.length > 0) && (
          <div ref={alerta} tabIndex={-1} className="alerta" role="alert" style={{ marginBottom: 24 }}>
            {indisponiveis.length > 0 ? (
              <>
                <strong>Alguns jogos acabaram de sair do estoque. Ajustamos seu carrinho:</strong>
                <ul>
                  {indisponiveis.map((i) => (
                    <li key={i.slug}>
                      {i.nome}: {i.disponivel > 0 ? `só ${i.disponivel} disponível(is)` : 'esgotado, removido do carrinho'}
                    </li>
                  ))}
                </ul>
                {itens.length > 0 ? 'Confira o resumo e envie de novo.' : <Link to="/jogos">Ver outros jogos</Link>}
              </>
            ) : (
              erroGeral
            )}
          </div>
        )}

        <div className="carrinho">
          <form className="form-pedido" onSubmit={onSubmit} noValidate>
            <fieldset className="form-bloco">
              <legend>Seus dados</legend>
              <div className="form-linha">
                <Campo rotulo="Nome" erro={erros.nome}>
                  <input value={f.nome} onChange={(e) => set('nome', e.target.value)} autoComplete="name" required />
                </Campo>
                <Campo rotulo="WhatsApp" erro={erros.telefone} dica="É por aqui que combinamos o pagamento.">
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    value={f.telefone}
                    onChange={(e) => set('telefone', mascaraTelefone(e.target.value))}
                    placeholder="(11) 98765-4321"
                    required
                  />
                </Campo>
              </div>
              <p className="campo-dica">
                Confirmação vai para <strong>{cliente.email}</strong>.
              </p>
            </fieldset>

            <fieldset className="form-bloco">
              <legend>Entrega</legend>
              <div className="opcoes-entrega" role="radiogroup" aria-describedby={erros.entrega ? 'erro-entrega' : undefined}>
                <label className="opcao-entrega">
                  <input
                    type="radio"
                    name="entrega"
                    checked={f.entrega === 'retirada'}
                    onChange={() => set('entrega', 'retirada')}
                  />
                  <span>
                    <strong>Retirar com a gente</strong>
                    <small>Sem frete. Combinamos o melhor horário.</small>
                  </span>
                </label>
                <label className="opcao-entrega">
                  <input
                    type="radio"
                    name="entrega"
                    checked={f.entrega === 'envio'}
                    onChange={() => set('entrega', 'envio')}
                  />
                  <span>
                    <strong>Receber em casa</strong>
                    <small>Calculamos o frete para o seu CEP.</small>
                  </span>
                </label>
              </div>
              {erros.entrega && (
                <p id="erro-entrega" className="campo-erro">
                  {erros.entrega}
                </p>
              )}

              {f.entrega === 'envio' && (
                <>
                  <div className="form-linha">
                    <Campo rotulo="CEP" erro={erros.cep}>
                      <input
                        inputMode="numeric"
                        autoComplete="postal-code"
                        value={f.cep}
                        onChange={(e) => set('cep', mascaraCep(e.target.value))}
                        placeholder="00000-000"
                      />
                    </Campo>
                    <Campo rotulo="Rua" erro={erros.logradouro}>
                      <input
                        autoComplete="address-line1"
                        value={f.logradouro}
                        onChange={(e) => set('logradouro', e.target.value)}
                      />
                    </Campo>
                  </div>
                  <div className="form-linha">
                    <Campo rotulo="Número" erro={erros.numero}>
                      <input value={f.numero} onChange={(e) => set('numero', e.target.value)} />
                    </Campo>
                    <Campo rotulo="Complemento" opcional>
                      <input
                        autoComplete="address-line2"
                        value={f.complemento}
                        onChange={(e) => set('complemento', e.target.value)}
                      />
                    </Campo>
                    <Campo rotulo="Bairro" erro={erros.bairro}>
                      <input value={f.bairro} onChange={(e) => set('bairro', e.target.value)} />
                    </Campo>
                  </div>
                  <div className="form-linha">
                    <Campo rotulo="Cidade" erro={erros.cidade}>
                      <input
                        autoComplete="address-level2"
                        value={f.cidade}
                        onChange={(e) => set('cidade', e.target.value)}
                      />
                    </Campo>
                    <Campo rotulo="Estado" erro={erros.uf}>
                      <select autoComplete="address-level1" value={f.uf} onChange={(e) => set('uf', e.target.value)}>
                        <option value="">Escolha</option>
                        {UFS.map((u) => (
                          <option key={u}>{u}</option>
                        ))}
                      </select>
                    </Campo>
                  </div>
                </>
              )}
            </fieldset>

            <fieldset className="form-bloco">
              <legend>Observações</legend>
              <Campo rotulo="Algo que devemos saber?" opcional erro={erros.observacoes}>
                <textarea
                  value={f.observacoes}
                  onChange={(e) => set('observacoes', e.target.value)}
                  placeholder="Ex.: é presente, pode embrulhar?"
                  maxLength={1000}
                />
              </Campo>
            </fieldset>

            <button type="submit" className="btn btn-primario" disabled={enviando || itens.length === 0}>
              {enviando ? 'Enviando pedido…' : 'Confirmar pedido'}
            </button>
          </form>

          <aside className="resumo-pedido" aria-labelledby="resumo-titulo">
            <h2 id="resumo-titulo">Seu pedido</h2>
            <ul className="resumo-itens">
              {itens.map((i) => (
                <li key={i.slug}>
                  <span>
                    {i.quantidade} × {i.nome}
                  </span>
                  <span>{formatarPreco(i.preco_centavos * i.quantidade)}</span>
                </li>
              ))}
            </ul>
            <dl className="resumo-linhas">
              <div>
                <dt>Frete</dt>
                <dd>{f.entrega === 'retirada' ? 'Grátis (retirada)' : f.entrega === 'envio' ? 'A combinar' : '—'}</dd>
              </div>
              <div className="resumo-total">
                <dt>
                  Total{f.entrega === 'envio' ? ' sem frete' : ''} ({unidades} {unidades === 1 ? 'item' : 'itens'})
                </dt>
                <dd>{formatarPreco(subtotal)}</dd>
              </div>
            </dl>
            <Link to="/carrinho">Editar carrinho</Link>
          </aside>
        </div>
      </div>
    </div>
  )
}
