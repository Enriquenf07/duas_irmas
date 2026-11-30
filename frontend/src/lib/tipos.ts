// Espelha as respostas JSON do backend (internal/catalogo e internal/pedidos).

export type JogoResumo = {
  slug: string
  nome: string
  editora: string | null
  categoria: string | null
  capa_url: string | null
  capa_alt: string | null
  jogadores_min: number | null
  jogadores_max: number | null
  duracao_minutos: number | null
  idade_minima: number | null
  preco_centavos: number
  /** preço "de" riscado (promoção) */
  preco_de_centavos: number | null
  estoque: number
  destaque: boolean
}

export type JogoDetalhe = JogoResumo & {
  descricao: string | null
  /** o que vem na caixa */
  conteudo: string[]
}

export type StatusPedido = 'aguardando_pagamento' | 'pago' | 'enviado' | 'entregue' | 'cancelado'

export type ItemPedido = {
  slug: string
  nome: string
  capa_url: string | null
  preco_unit_centavos: number
  quantidade: number
}

export type Pedido = {
  id: string
  codigo: string
  status: StatusPedido
  nome: string
  email: string
  telefone: string
  entrega: 'retirada' | 'envio'
  cep: string | null
  logradouro: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  observacoes: string | null
  subtotal_centavos: number
  /** null = frete a combinar */
  frete_centavos: number | null
  total_centavos: number
  criado_em: string
  itens: ItemPedido[]
}

export const rotuloStatus: Record<StatusPedido, string> = {
  aguardando_pagamento: 'Aguardando pagamento',
  pago: 'Pago',
  enviado: 'Enviado',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
}
