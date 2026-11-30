import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <section className="container" style={{ padding: 'clamp(56px, 10vw, 120px) var(--gutter)', maxWidth: 720 }}>
      <p className="eyebrow">Página não encontrada</p>
      <h1 style={{ fontSize: 'clamp(2.2rem, 5vw, 3.2rem)', margin: '14px 0 20px' }}>
        Ops, essa carta não está no baralho.
      </h1>
      <p style={{ marginBottom: 32, color: 'var(--texto-suave)', fontSize: '1.1rem' }}>
        O endereço pode ter mudado. Que tal dar uma olhada nos jogos?
      </p>
      <Link className="btn btn-primario" to="/jogos">
        Ver todos os jogos
      </Link>
    </section>
  )
}
