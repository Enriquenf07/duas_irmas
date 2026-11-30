const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 34990 → "R$ 349,90" */
export function formatarPreco(centavos: number) {
  return moeda.format(centavos / 100)
}

/** "2 a 4 jogadores", "1 jogador", "a partir de 2 jogadores" */
export function formatarJogadores(min: number | null, max: number | null) {
  if (min == null && max == null) return null
  if (min != null && max != null) {
    if (min === max) return `${min} ${min === 1 ? 'jogador' : 'jogadores'}`
    return `${min} a ${max} jogadores`
  }
  if (min != null) return `a partir de ${min} ${min === 1 ? 'jogador' : 'jogadores'}`
  return `até ${max} jogadores`
}

/** 90 → "90 min", 120 → "2 h", 150 → "2 h 30 min" */
export function formatarDuracao(minutos: number | null) {
  if (minutos == null) return null
  if (minutos < 60) return `${minutos} min`
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

/** "2026-11-30T14:02:00Z" → "30/11/2026" */
export function formatarData(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR')
}

/** "11987654321" → "(11) 98765-4321" */
export function formatarTelefone(digitos: string) {
  const d = digitos.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return digitos
}

/** desconto em % entre o preço "de" e o "por" */
export function desconto(por: number, de: number | null) {
  if (!de || de <= por) return null
  return Math.round((1 - por / de) * 100)
}
