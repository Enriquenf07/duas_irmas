// Depoimentos REAIS de clientes, com autorização de uso.
// A seção de depoimentos só aparece no site quando esta lista tiver itens.

export type Depoimento = {
  texto: string
  nome: string
  /** ex.: "Cliente desde 2026" */
  detalhe?: string
}

export const depoimentos: Depoimento[] = []
