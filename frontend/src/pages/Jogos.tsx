import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import { faleConoscoHref, isExterno, useContato } from '../lib/contato'
import type { JogoResumo } from '../lib/tipos'
import GameCard from '../components/GameCard'
import './Loja.css'

type Ordem = 'destaques' | 'menor-preco' | 'maior-preco' | 'nome'

const duracoes: Record<string, { rotulo: string; ok: (m: number) => boolean }> = {
  rapido: { rotulo: 'Até 30 min', ok: (m) => m <= 30 },
  medio: { rotulo: 'Até 1 hora', ok: (m) => m <= 60 },
  longo: { rotulo: 'Até 2 horas', ok: (m) => m <= 120 },
  epico: { rotulo: 'Mais de 2 horas', ok: (m) => m > 120 },
}

const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

const unicos = (xs: (string | null)[]) =>
  [...new Set(xs.filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, 'pt-BR'))

export default function Jogos() {
  const [jogos, setJogos] = useState<JogoResumo[] | null>(null)
  const [erro, setErro] = useState(false)
  // filtros ficam na URL: dá para compartilhar uma busca (ex.: /jogos?jogadores=2)
  const [params, setParams] = useSearchParams()
  const contato = useContato()

  const busca = params.get('busca') ?? ''
  const categoria = params.get('categoria') ?? ''
  const jogadores = Number(params.get('jogadores')) || 0
  const duracao = params.get('duracao') ?? ''
  const soDisponiveis = params.get('disponiveis') === '1'
  const ordemParam = params.get('ordem')
  const ordem: Ordem =
    ordemParam === 'menor-preco' || ordemParam === 'maior-preco' || ordemParam === 'nome' ? ordemParam : 'destaques'

  useEffect(() => {
    document.title = 'Jogos · Duas Irmãs Jogos'
    api<{ jogos: JogoResumo[] }>('/api/v1/jogos?limite=200')
      .then((r) => setJogos(r.jogos))
      .catch(() => setErro(true))
  }, [])

  function setFiltro(chave: string, valor: string) {
    setParams(
      (p) => {
        const novo = new URLSearchParams(p)
        if (valor) novo.set(chave, valor)
        else novo.delete(chave)
        return novo
      },
      { replace: true },
    )
  }

  const categorias = useMemo(() => unicos((jogos ?? []).map((j) => j.categoria)), [jogos])

  const resultado = useMemo(() => {
    if (!jogos) return []
    const termo = semAcento(busca.trim())
    const filtrados = jogos.filter(
      (j) =>
        (!termo || semAcento(`${j.nome} ${j.editora ?? ''} ${j.categoria ?? ''}`).includes(termo)) &&
        (!categoria || j.categoria === categoria) &&
        (!jogadores ||
          ((j.jogadores_min ?? 1) <= jogadores && (j.jogadores_max ?? j.jogadores_min ?? 99) >= jogadores)) &&
        (!duracao || (j.duracao_minutos != null && duracoes[duracao]?.ok(j.duracao_minutos))) &&
        (!soDisponiveis || j.estoque > 0),
    )
    const ordenados = [...filtrados]
    if (ordem === 'menor-preco') ordenados.sort((a, b) => a.preco_centavos - b.preco_centavos)
    if (ordem === 'maior-preco') ordenados.sort((a, b) => b.preco_centavos - a.preco_centavos)
    if (ordem === 'nome') ordenados.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    return ordenados // 'destaques': a API já devolve nessa ordem
  }, [jogos, busca, categoria, jogadores, duracao, soDisponiveis, ordem])

  const temFiltro = Boolean(busca || categoria || jogadores || duracao || soDisponiveis)
  const fale = faleConoscoHref(contato, 'Olá! Procurei no site e não encontrei o jogo que eu queria. Vocês conseguem?')
  const limpar = () => setParams(ordem === 'destaques' ? {} : { ordem }, { replace: true })

  return (
    <div>
      <header className="pagina-topo">
        <div className="container">
          <p className="eyebrow">Catálogo</p>
          <h1>Qual vai ser a próxima partida?</h1>
          <p>Filtre por quantas pessoas vão jogar e quanto tempo vocês têm. A gente cuida do resto.</p>
        </div>
      </header>

      <div className="container pagina-corpo">
        <form className="filtros" role="search" onSubmit={(e) => e.preventDefault()} aria-label="Filtrar jogos">
          <div className="filtro filtro-busca">
            <label htmlFor="f-busca">Buscar</label>
            <input
              id="f-busca"
              type="search"
              value={busca}
              onChange={(e) => setFiltro('busca', e.target.value)}
              placeholder="Nome do jogo, editora ou tipo"
            />
          </div>

          <div className="filtro">
            <label htmlFor="f-categoria">Tipo de jogo</label>
            <select id="f-categoria" value={categoria} onChange={(e) => setFiltro('categoria', e.target.value)}>
              <option value="">Todos</option>
              {categorias.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="filtro">
            <label htmlFor="f-jogadores">Jogadores</label>
            <select
              id="f-jogadores"
              value={jogadores || ''}
              onChange={(e) => setFiltro('jogadores', e.target.value)}
            >
              <option value="">Qualquer número</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? 'Solo (1)' : n === 8 ? '8 ou mais' : `${n} pessoas`}
                </option>
              ))}
            </select>
          </div>

          <div className="filtro">
            <label htmlFor="f-duracao">Duração</label>
            <select id="f-duracao" value={duracao} onChange={(e) => setFiltro('duracao', e.target.value)}>
              <option value="">Qualquer</option>
              {Object.entries(duracoes).map(([v, d]) => (
                <option key={v} value={v}>
                  {d.rotulo}
                </option>
              ))}
            </select>
          </div>

          <div className="filtro">
            <label htmlFor="f-ordem">Ordenar por</label>
            <select
              id="f-ordem"
              value={ordem}
              onChange={(e) => setFiltro('ordem', e.target.value === 'destaques' ? '' : e.target.value)}
            >
              <option value="destaques">Destaques</option>
              <option value="menor-preco">Menor preço</option>
              <option value="maior-preco">Maior preço</option>
              <option value="nome">Nome (A–Z)</option>
            </select>
          </div>
        </form>

        <div className="resumo-busca">
          <p aria-live="polite">
            {jogos &&
              (resultado.length === 0
                ? 'Nenhum jogo encontrado'
                : `${resultado.length} ${resultado.length === 1 ? 'jogo encontrado' : 'jogos encontrados'}`)}
          </p>
          <label className="filtro-check">
            <input
              type="checkbox"
              checked={soDisponiveis}
              onChange={(e) => setFiltro('disponiveis', e.target.checked ? '1' : '')}
            />
            Só com estoque
          </label>
          {temFiltro && (
            <button type="button" className="link-btn" onClick={limpar}>
              Limpar filtros
            </button>
          )}
        </div>

        {!jogos && !erro && (
          <div className="jogos-grid" aria-busy="true" aria-label="Carregando jogos">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="game-card game-card-esqueleto" />
            ))}
          </div>
        )}

        {erro && (
          <div className="vazio">
            <h2>Não conseguimos carregar os jogos agora.</h2>
            <p>Tente novamente em instantes.</p>
            <button type="button" className="btn btn-primario" onClick={() => location.reload()}>
              Tentar de novo
            </button>
          </div>
        )}

        {jogos && resultado.length > 0 && (
          <div className="jogos-grid">
            {resultado.map((j) => (
              <GameCard key={j.slug} jogo={j} nivelTitulo="h2" />
            ))}
          </div>
        )}

        {jogos && resultado.length === 0 && (
          <div className="vazio">
            <h2>{temFiltro ? 'Nenhum jogo com esses filtros' : 'Estamos arrumando a prateleira'}</h2>
            <p>
              {temFiltro
                ? 'Tente outra combinação ou peça pra gente: talvez dê para encomendar.'
                : 'Os primeiros jogos chegam em breve.'}
            </p>
            <div className="vazio-acoes">
              {temFiltro && (
                <button type="button" className="btn btn-primario" onClick={limpar}>
                  Ver todos os jogos
                </button>
              )}
              <a
                className={`btn ${temFiltro ? 'btn-contorno-escuro' : 'btn-primario'}`}
                href={fale}
                {...(isExterno(fale) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                Fale com a gente
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
