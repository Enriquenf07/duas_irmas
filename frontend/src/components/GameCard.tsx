import { Link } from 'react-router-dom'
import { useCarrinho } from '../lib/carrinho'
import { desconto, formatarDuracao, formatarJogadores, formatarPreco } from '../lib/format'
import type { JogoResumo } from '../lib/tipos'

type Props = {
  jogo: JogoResumo
  /** título como h2 (página de jogos) ou h3 (dentro de uma seção da home) */
  nivelTitulo?: 'h2' | 'h3'
}

// O card inteiro é clicável (o link do título se estende sobre ele); o botão de
// adicionar fica por cima, com seu próprio rótulo para leitores de tela.
export default function GameCard({ jogo, nivelTitulo = 'h3' }: Props) {
  const { itens, adicionar } = useCarrinho()
  const Titulo = nivelTitulo
  const esgotado = jogo.estoque <= 0
  const noCarrinho = itens.find((i) => i.slug === jogo.slug)?.quantidade ?? 0
  const podeAdicionar = !esgotado && noCarrinho < Math.min(jogo.estoque, 20)
  const off = desconto(jogo.preco_centavos, jogo.preco_de_centavos)
  const fatos = [formatarJogadores(jogo.jogadores_min, jogo.jogadores_max), formatarDuracao(jogo.duracao_minutos)]
    .filter(Boolean)
    .join(' · ')

  return (
    <article className={`game-card ${esgotado ? 'game-card-esgotado' : ''}`}>
      <div className="game-card-imagem">
        {jogo.capa_url ? (
          <img src={jogo.capa_url} alt={jogo.capa_alt ?? ''} loading="lazy" />
        ) : (
          <div className="game-card-sem-foto" aria-hidden="true">
            {jogo.nome.slice(0, 1)}
          </div>
        )}
        <div className="game-card-selos">
          {esgotado && <span className="selo selo-esgotado">Esgotado</span>}
          {!esgotado && off && <span className="selo selo-promo">-{off}%</span>}
          {!esgotado && jogo.estoque <= 3 && <span className="selo">Últimas unidades</span>}
        </div>
      </div>

      <div className="game-card-corpo">
        {jogo.categoria && <p className="eyebrow">{jogo.categoria}</p>}
        <Titulo className="game-card-titulo">
          <Link to={`/jogos/${jogo.slug}`} className="game-card-link">
            {jogo.nome}
          </Link>
        </Titulo>
        {fatos && <p className="game-card-fatos">{fatos}</p>}

        <div className="game-card-rodape">
          <p className="preco">
            {off && jogo.preco_de_centavos && (
              <s className="preco-de">
                <span className="sr-only">de </span>
                {formatarPreco(jogo.preco_de_centavos)}
              </s>
            )}
            <strong>
              {off && <span className="sr-only">por </span>}
              {formatarPreco(jogo.preco_centavos)}
            </strong>
          </p>
          {!esgotado && (
            <button
              type="button"
              className="btn btn-primario btn-pequeno game-card-add"
              onClick={() => adicionar(jogo)}
              disabled={!podeAdicionar}
            >
              {noCarrinho ? `No carrinho (${noCarrinho})` : 'Adicionar'}
              <span className="sr-only"> {jogo.nome} ao carrinho</span>
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
