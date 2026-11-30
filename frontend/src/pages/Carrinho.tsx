import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { limiteDoItem, useCarrinho } from '../lib/carrinho'
import { formatarPreco } from '../lib/format'
import './Loja.css'

export default function Carrinho() {
  const { itens, unidades, subtotal, definirQuantidade, remover } = useCarrinho()

  useEffect(() => {
    document.title = 'Carrinho · Duas Irmãs Jogos'
  }, [])

  return (
    <div>
      <header className="pagina-topo">
        <div className="container">
          <p className="eyebrow">Seu pedido</p>
          <h1>Carrinho</h1>
        </div>
      </header>

      <div className="container pagina-corpo">
        {itens.length === 0 ? (
          <div className="vazio">
            <h2>Seu carrinho está vazio</h2>
            <p>Que tal escolher o jogo da próxima reunião de família?</p>
            <Link className="btn btn-primario" to="/jogos">
              Ver os jogos
            </Link>
          </div>
        ) : (
          <div className="carrinho">
            <ul className="carrinho-itens" aria-label="Jogos no carrinho">
              {itens.map((i) => {
                const max = limiteDoItem(i)
                return (
                  <li key={i.slug} className="carrinho-item">
                    <div className="carrinho-item-foto">{i.capa_url && <img src={i.capa_url} alt="" />}</div>
                    <div>
                      <h2>
                        <Link to={`/jogos/${i.slug}`}>{i.nome}</Link>
                      </h2>
                      <p className="carrinho-item-unit">{formatarPreco(i.preco_centavos)} cada</p>
                      <div className="carrinho-item-controles">
                        <div className="qtd" role="group" aria-label={`Quantidade de ${i.nome}`}>
                          <button
                            type="button"
                            onClick={() => definirQuantidade(i.slug, i.quantidade - 1)}
                            aria-label={i.quantidade === 1 ? `Remover ${i.nome}` : 'Diminuir quantidade'}
                          >
                            −
                          </button>
                          <output aria-live="polite">{i.quantidade}</output>
                          <button
                            type="button"
                            onClick={() => definirQuantidade(i.slug, i.quantidade + 1)}
                            disabled={i.quantidade >= max}
                            aria-label="Aumentar quantidade"
                          >
                            +
                          </button>
                        </div>
                        <button type="button" className="link-btn" onClick={() => remover(i.slug)}>
                          Remover<span className="sr-only"> {i.nome}</span>
                        </button>
                      </div>
                      {i.quantidade >= max && max > 0 && (
                        <p className="carrinho-aviso">
                          {max === i.estoque ? 'Você já pegou todo o estoque deste jogo.' : 'Limite por pedido.'}
                        </p>
                      )}
                    </div>
                    <p className="carrinho-item-total">{formatarPreco(i.preco_centavos * i.quantidade)}</p>
                  </li>
                )
              })}
            </ul>

            <aside className="resumo-pedido" aria-labelledby="resumo-titulo">
              <h2 id="resumo-titulo">Resumo</h2>
              <dl className="resumo-linhas">
                <div>
                  <dt>
                    {unidades} {unidades === 1 ? 'item' : 'itens'}
                  </dt>
                  <dd>{formatarPreco(subtotal)}</dd>
                </div>
                <div>
                  <dt>Frete</dt>
                  <dd>Calculado depois</dd>
                </div>
                <div className="resumo-total">
                  <dt>Subtotal</dt>
                  <dd>{formatarPreco(subtotal)}</dd>
                </div>
              </dl>
              <Link className="btn btn-primario" to="/finalizar">
                Fechar pedido
              </Link>
              <p className="resumo-nota">
                Você não paga agora: fechando o pedido, os jogos ficam reservados e a gente chama no WhatsApp para
                combinar o Pix e a entrega.
              </p>
              <Link to="/jogos">← Continuar comprando</Link>
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}
