import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import { limiteDoItem, useCarrinho } from '../lib/carrinho'
import { faleConoscoHref, isExterno, useContato } from '../lib/contato'
import { desconto, formatarDuracao, formatarJogadores, formatarPreco } from '../lib/format'
import type { JogoDetalhe } from '../lib/tipos'
import './Loja.css'

type Estado = { tipo: 'carregando' } | { tipo: 'nao-encontrado' } | { tipo: 'erro' } | { tipo: 'ok'; j: JogoDetalhe }

function Paragrafos({ texto }: { texto: string }) {
  return (
    <>
      {texto
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p, i) => (
          <p key={i}>{p}</p>
        ))}
    </>
  )
}

export default function Jogo() {
  const { slug = '' } = useParams()
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' })
  const [quantidade, setQuantidade] = useState(1)
  const [adicionado, setAdicionado] = useState(false)
  const { itens, adicionar } = useCarrinho()
  const contato = useContato()

  useEffect(() => {
    setEstado({ tipo: 'carregando' })
    setQuantidade(1)
    setAdicionado(false)
    api<JogoDetalhe>(`/api/v1/jogos/${encodeURIComponent(slug)}`)
      .then((j) => setEstado({ tipo: 'ok', j }))
      .catch((e) => setEstado({ tipo: e instanceof ApiError && e.status === 404 ? 'nao-encontrado' : 'erro' }))
  }, [slug])

  useEffect(() => {
    if (estado.tipo !== 'ok') return
    const { j } = estado
    document.title = `${j.nome} · Duas Irmãs Jogos`
    const meta = document.querySelector('meta[name="description"]')
    const anterior = meta?.getAttribute('content') ?? ''
    if (j.descricao) meta?.setAttribute('content', j.descricao.slice(0, 160))
    return () => meta?.setAttribute('content', anterior)
  }, [estado])

  if (estado.tipo === 'carregando') {
    return <div className="container pagina-corpo jogo-carregando" aria-busy="true" aria-label="Carregando jogo" />
  }

  if (estado.tipo !== 'ok') {
    return (
      <div className="container pagina-corpo">
        <div className="vazio">
          <p className="eyebrow">{estado.tipo === 'erro' ? 'Algo deu errado' : 'Jogo não encontrado'}</p>
          <h1>
            {estado.tipo === 'erro' ? 'Não conseguimos carregar este jogo agora.' : 'Este jogo saiu da prateleira.'}
          </h1>
          <p>
            {estado.tipo === 'erro'
              ? 'Tente novamente em instantes.'
              : 'Ele pode ter saído do catálogo ou o endereço mudou.'}
          </p>
          <Link className="btn btn-primario" to="/jogos">
            Ver todos os jogos
          </Link>
        </div>
      </div>
    )
  }

  const { j } = estado
  const esgotado = j.estoque <= 0
  const noCarrinho = itens.find((i) => i.slug === j.slug)?.quantidade ?? 0
  const maximo = Math.max(0, limiteDoItem(j) - noCarrinho)
  const off = desconto(j.preco_centavos, j.preco_de_centavos)
  const jogadores = formatarJogadores(j.jogadores_min, j.jogadores_max)
  const duracao = formatarDuracao(j.duracao_minutos)
  const avise = faleConoscoHref(contato, `Olá! Quero ser avisado(a) quando o jogo "${j.nome}" voltar ao estoque.`)

  function onAdicionar() {
    adicionar(j, quantidade)
    setAdicionado(true)
    setQuantidade(1)
  }

  return (
    <div className="container pagina-corpo">
      <Link to="/jogos" className="jogo-voltar">
        ← Todos os jogos
      </Link>

      <article className="jogo">
        <div className="jogo-foto">
          {j.capa_url ? (
            <img src={j.capa_url} alt={j.capa_alt ?? ''} />
          ) : (
            <div className="game-card-sem-foto" aria-hidden="true">
              {j.nome.slice(0, 1)}
            </div>
          )}
        </div>

        <div className="jogo-info">
          {j.categoria && <p className="eyebrow">{j.categoria}</p>}
          <h1>{j.nome}</h1>
          {j.editora && <p className="jogo-editora">{j.editora}</p>}

          {(jogadores || duracao || j.idade_minima != null) && (
            <ul className="jogo-fatos">
              {jogadores && (
                <li>
                  <span>Jogadores</span>
                  <strong>{jogadores}</strong>
                </li>
              )}
              {duracao && (
                <li>
                  <span>Partida</span>
                  <strong>{duracao}</strong>
                </li>
              )}
              {j.idade_minima != null && (
                <li>
                  <span>Idade</span>
                  <strong>{j.idade_minima}+ anos</strong>
                </li>
              )}
            </ul>
          )}

          <section className="jogo-compra" aria-label="Comprar">
            <p className="preco">
              {off && j.preco_de_centavos && (
                <s className="preco-de">
                  <span className="sr-only">de </span>
                  {formatarPreco(j.preco_de_centavos)}
                </s>
              )}
              <strong>
                {off && <span className="sr-only">por </span>}
                {formatarPreco(j.preco_centavos)}
              </strong>
            </p>

            {esgotado ? (
              <>
                <p className="jogo-estoque jogo-estoque-baixo">Esgotado no momento.</p>
                <a
                  className="btn btn-contorno-escuro"
                  href={avise}
                  {...(isExterno(avise) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                >
                  Quero ser avisado(a)
                </a>
              </>
            ) : (
              <>
                <p className={`jogo-estoque ${j.estoque <= 3 ? 'jogo-estoque-baixo' : ''}`}>
                  {j.estoque <= 3
                    ? j.estoque === 1
                      ? 'Última unidade!'
                      : `Últimas ${j.estoque} unidades`
                    : 'Em estoque, pronto para sair'}
                </p>
                <div className="jogo-compra-acoes">
                  <div className="qtd" role="group" aria-label="Quantidade">
                    <button
                      type="button"
                      onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                      disabled={quantidade <= 1}
                      aria-label="Diminuir quantidade"
                    >
                      −
                    </button>
                    <output aria-live="polite">{Math.min(quantidade, Math.max(1, maximo))}</output>
                    <button
                      type="button"
                      onClick={() => setQuantidade((q) => Math.min(maximo, q + 1))}
                      disabled={quantidade >= maximo}
                      aria-label="Aumentar quantidade"
                    >
                      +
                    </button>
                  </div>
                  <button type="button" className="btn btn-primario" onClick={onAdicionar} disabled={maximo === 0}>
                    {maximo === 0 ? 'Todo o estoque já está no carrinho' : 'Adicionar ao carrinho'}
                  </button>
                </div>
                {adicionado && (
                  <p className="jogo-adicionado" role="status">
                    Adicionado! <Link to="/carrinho">Ver carrinho ({noCarrinho})</Link>
                  </p>
                )}
              </>
            )}
          </section>

          {j.descricao && (
            <section className="jogo-secao" aria-labelledby="sobre">
              <h2 id="sobre">Sobre o jogo</h2>
              <div className="texto-corrido">
                <Paragrafos texto={j.descricao} />
              </div>
            </section>
          )}

          {j.conteudo.length > 0 && (
            <section className="jogo-secao" aria-labelledby="caixa">
              <h2 id="caixa">O que vem na caixa</h2>
              <ul className="lista-caixa">
                {j.conteudo.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </article>
    </div>
  )
}
