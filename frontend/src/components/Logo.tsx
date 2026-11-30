// Logotipo provisório: dois meeples (as irmãs) + nome.
// Quando o arquivo oficial chegar, troque por: <img src={logo} alt="Duas Irmãs Jogos" />
type Props = { tom?: 'claro' | 'escuro' }

export function Meeple({ cor, className }: { cor: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path
        fill={cor}
        d="M16 2a5.5 5.5 0 0 1 5.5 5.5c0 1.6-.7 3-1.7 4 3.5.6 9.2 2.2 9.2 5.5 0 1.8-2.4 2.4-5.6 2.3l3.2 8.5c.4 1.2-.4 2.2-1.6 2.2h-5.2L16 23.5 12.2 30H7c-1.2 0-2-1-1.6-2.2l3.2-8.5C5.4 19.4 3 18.8 3 17c0-3.3 5.7-4.9 9.2-5.5-1-1-1.7-2.4-1.7-4A5.5 5.5 0 0 1 16 2Z"
      />
    </svg>
  )
}

export default function Logo({ tom = 'escuro' }: Props) {
  return (
    <span className={`logo logo-${tom}`} aria-label="Duas Irmãs Jogos">
      <span className="logo-meeples" aria-hidden="true">
        <Meeple cor="var(--primaria)" className="logo-meeple" />
        <Meeple cor="var(--destaque)" className="logo-meeple logo-meeple-2" />
      </span>
      <span className="logo-texto" aria-hidden="true">
        <span className="logo-nome">Duas Irmãs</span>
        <span className="logo-sub">jogos de mesa</span>
      </span>
    </span>
  )
}
