import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { faleConoscoHref, isExterno, useContato } from '../lib/contato'
import type { JogoResumo } from '../lib/tipos'
import { depoimentos } from '../content/depoimentos'
import GameCard from '../components/GameCard'
import Ilustracao from '../components/Ilustracao'
import './Home.css'
import './Loja.css'

type EstadoJogos = { tipo: 'carregando' } | { tipo: 'erro' } | { tipo: 'ok'; jogos: JogoResumo[] }

const passos = [
  {
    titulo: 'Escolha seus jogos',
    texto: 'Navegue pelo catálogo, filtre por número de jogadores ou tempo de partida e coloque no carrinho.',
  },
  {
    titulo: 'Feche o pedido',
    texto: 'Entre com seu e-mail (sem senha), diga se prefere retirar ou receber em casa. Os jogos ficam reservados para você.',
  },
  {
    titulo: 'A gente chama no WhatsApp',
    texto: 'Combinamos o pagamento por Pix e, se for envio, o frete para o seu CEP. Simples e com gente de verdade do outro lado.',
  },
]

const diferenciais = [
  {
    titulo: 'Curadoria de quem joga',
    texto: 'Cada jogo do catálogo foi testado na nossa mesa. Se não diverte, não entra.',
  },
  {
    titulo: 'Ajuda para escolher',
    texto: 'Em dúvida entre dois jogos? Conte quem vai jogar e a gente indica o que combina com o seu grupo.',
  },
  {
    titulo: 'Para todas as idades',
    texto: 'Do primeiro jogo das crianças ao estratégico de três horas: tem opção para cada tipo de mesa.',
  },
]

function linkProps(href: string) {
  return isExterno(href) ? { href, target: '_blank', rel: 'noopener noreferrer' } : { href }
}

export default function Home() {
  const contato = useContato()
  const fale = faleConoscoHref(contato, 'Olá! Queria uma ajuda para escolher um jogo.')
  const [estado, setEstado] = useState<EstadoJogos>({ tipo: 'carregando' })

  useEffect(() => {
    document.title = 'Duas Irmãs Jogos — jogos de tabuleiro e cartas'
    api<{ jogos: JogoResumo[] }>('/api/v1/jogos?limite=8')
      .then((r) => setEstado({ tipo: 'ok', jogos: r.jogos }))
      .catch(() => setEstado({ tipo: 'erro' }))
  }, [])

  return (
    <>
      {/* ---------- HERO ---------- */}
      <section className="hero" aria-labelledby="hero-titulo">
        <div className="container hero-grid">
          <div className="hero-conteudo">
            <p className="eyebrow eyebrow-destaque">Jogos de tabuleiro e cartas</p>
            <h1 id="hero-titulo">
              Mais tempo em volta da <span className="hero-marca">mesa</span>.
            </h1>
            <p className="hero-sub">
              Jogos escolhidos a dedo por duas irmãs que jogam juntas desde sempre. Para a família, para os
              amigos e para aquele domingo que pede mais uma partida.
            </p>
            <div className="hero-acoes">
              <Link className="btn btn-destaque" to="/jogos">
                Ver todos os jogos
              </Link>
              <a className="btn btn-contorno-claro" {...linkProps(fale)}>
                Me ajuda a escolher
              </a>
            </div>
          </div>
          <div className="hero-arte">
            <Ilustracao />
          </div>
        </div>
      </section>

      {/* ---------- JOGOS ---------- */}
      <section id="jogos" className="secao" aria-labelledby="jogos-titulo">
        <div className="container">
          <header className="secao-cabecalho">
            <p className="eyebrow">Na prateleira</p>
            <h2 id="jogos-titulo">Nossos queridinhos</h2>
            <p className="secao-intro">Os jogos que mais saem da prateleira (e da nossa mesa).</p>
          </header>

          {estado.tipo === 'carregando' && (
            <div className="jogos-grid" aria-busy="true" aria-label="Carregando jogos">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="game-card game-card-esqueleto" />
              ))}
            </div>
          )}

          {estado.tipo === 'ok' && estado.jogos.length > 0 && (
            <>
              <div className="jogos-grid">
                {estado.jogos.map((j) => (
                  <GameCard key={j.slug} jogo={j} />
                ))}
              </div>
              <div className="secao-mais">
                <Link className="btn btn-contorno-escuro" to="/jogos">
                  Ver o catálogo completo
                </Link>
              </div>
            </>
          )}

          {(estado.tipo === 'erro' || (estado.tipo === 'ok' && estado.jogos.length === 0)) && (
            <div className="vazio">
              <h3>
                {estado.tipo === 'erro'
                  ? 'Não conseguimos carregar os jogos agora.'
                  : 'Estamos arrumando a prateleira.'}
              </h3>
              <p>
                {estado.tipo === 'erro'
                  ? 'Tente novamente em instantes ou fale direto com a gente.'
                  : 'Os primeiros jogos chegam em breve. Quer saber o que vem por aí? Chama a gente!'}
              </p>
              <a className="btn btn-primario" {...linkProps(fale)}>
                Fale com a gente
              </a>
            </div>
          )}
        </div>
      </section>

      {/* ---------- COMO FUNCIONA ---------- */}
      <section id="como-funciona" className="secao secao-clara" aria-labelledby="como-titulo">
        <div className="container">
          <header className="secao-cabecalho">
            <p className="eyebrow">Como comprar</p>
            <h2 id="como-titulo">Do carrinho à mesa em três jogadas</h2>
          </header>
          <ol className="passos">
            {passos.map((p, i) => (
              <li key={p.titulo}>
                <span className="passo-numero" aria-hidden="true">
                  {i + 1}
                </span>
                <h3>{p.titulo}</h3>
                <p>{p.texto}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------- DIFERENCIAIS ---------- */}
      <section className="secao" aria-labelledby="dif-titulo">
        <div className="container">
          <header className="secao-cabecalho">
            <p className="eyebrow">Por que a Duas Irmãs</p>
            <h2 id="dif-titulo">Uma loja feita por quem ama jogar</h2>
          </header>
          <ul className="diferenciais">
            {diferenciais.map((d) => (
              <li key={d.titulo}>
                <h3>{d.titulo}</h3>
                <p>{d.texto}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------- DEPOIMENTOS (só com depoimentos reais) ---------- */}
      {depoimentos.length > 0 && (
        <section className="secao secao-clara" aria-labelledby="depoimentos-titulo">
          <div className="container">
            <header className="secao-cabecalho">
              <p className="eyebrow">Quem já jogou</p>
              <h2 id="depoimentos-titulo">O que dizem nossos clientes</h2>
            </header>
            <ul className="depoimentos">
              {depoimentos.map((d) => (
                <li key={d.nome}>
                  <figure>
                    <blockquote>“{d.texto}”</blockquote>
                    <figcaption>
                      <strong>{d.nome}</strong>
                      {d.detalhe && <span>{d.detalhe}</span>}
                    </figcaption>
                  </figure>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ---------- CHAMADA FINAL ---------- */}
      <section className="cta-final" aria-labelledby="cta-titulo">
        <div className="container cta-final-inner">
          <h2 id="cta-titulo">Não sabe por onde começar?</h2>
          <p>Conte quantas pessoas vão jogar e o clima da partida. A gente sugere o jogo certo.</p>
          <div className="cta-final-acoes">
            <a className="btn btn-destaque" {...linkProps(fale)}>
              Pedir uma indicação
            </a>
            <Link className="btn btn-contorno-claro" to="/jogos">
              Explorar o catálogo
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
