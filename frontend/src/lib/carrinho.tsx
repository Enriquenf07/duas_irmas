/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { JogoResumo } from './tipos'

// O carrinho vive só no navegador (localStorage). Os preços aqui servem para
// mostrar ao cliente; o valor que vale é sempre o recalculado pelo backend.

export const MAX_POR_JOGO = 20

export type ItemCarrinho = {
  slug: string
  nome: string
  preco_centavos: number
  capa_url: string | null
  /** estoque conhecido na última vez que vimos o jogo */
  estoque: number
  quantidade: number
}

type CarrinhoCtx = {
  itens: ItemCarrinho[]
  unidades: number
  subtotal: number
  adicionar: (jogo: JogoResumo, quantidade?: number) => void
  definirQuantidade: (slug: string, quantidade: number) => void
  remover: (slug: string) => void
  limpar: () => void
}

const CHAVE = 'duasirmas:carrinho'

function ler(): ItemCarrinho[] {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE) ?? '[]')
    if (!Array.isArray(bruto)) return []
    return bruto.filter(
      (i): i is ItemCarrinho =>
        typeof i?.slug === 'string' && typeof i?.nome === 'string' && Number.isInteger(i?.quantidade) && i.quantidade > 0,
    )
  } catch {
    return []
  }
}

function limite(item: Pick<ItemCarrinho, 'estoque'>) {
  return Math.max(0, Math.min(MAX_POR_JOGO, item.estoque))
}

const Ctx = createContext<CarrinhoCtx | null>(null)

export function CarrinhoProvider({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<ItemCarrinho[]>(ler)

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(itens))
    } catch {
      // modo privado ou armazenamento cheio: o carrinho só não sobrevive ao recarregar
    }
  }, [itens])

  // mantém abas diferentes em sincronia
  useEffect(() => {
    const onStorage = (e: StorageEvent) => e.key === CHAVE && setItens(ler())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const adicionar = useCallback((jogo: JogoResumo, quantidade = 1) => {
    setItens((atual) => {
      const existente = atual.find((i) => i.slug === jogo.slug)
      const base = {
        slug: jogo.slug,
        nome: jogo.nome,
        preco_centavos: jogo.preco_centavos,
        capa_url: jogo.capa_url,
        estoque: jogo.estoque,
      }
      if (existente) {
        return atual.map((i) =>
          i.slug === jogo.slug ? { ...i, ...base, quantidade: Math.min(i.quantidade + quantidade, limite(base)) } : i,
        )
      }
      return [...atual, { ...base, quantidade: Math.min(quantidade, limite(base)) }].filter((i) => i.quantidade > 0)
    })
  }, [])

  const definirQuantidade = useCallback((slug: string, quantidade: number) => {
    setItens((atual) =>
      atual
        .map((i) => (i.slug === slug ? { ...i, quantidade: Math.min(Math.max(0, quantidade), limite(i)) } : i))
        .filter((i) => i.quantidade > 0),
    )
  }, [])

  const remover = useCallback((slug: string) => setItens((atual) => atual.filter((i) => i.slug !== slug)), [])
  const limpar = useCallback(() => setItens([]), [])

  const valor = useMemo(
    () => ({
      itens,
      unidades: itens.reduce((s, i) => s + i.quantidade, 0),
      subtotal: itens.reduce((s, i) => s + i.quantidade * i.preco_centavos, 0),
      adicionar,
      definirQuantidade,
      remover,
      limpar,
    }),
    [itens, adicionar, definirQuantidade, remover, limpar],
  )

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

export function useCarrinho() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useCarrinho fora do CarrinhoProvider')
  return c
}

export function limiteDoItem(item: Pick<ItemCarrinho, 'estoque'>) {
  return limite(item)
}

// ---------- volta depois do login ----------
// O link de acesso abre numa aba nova (pelo e-mail). Guardamos para onde a
// pessoa queria ir (ex.: /finalizar) para levá-la de volta depois de entrar.

const CHAVE_VOLTAR = 'duasirmas:voltar'

export function guardarVolta(caminho: string) {
  try {
    localStorage.setItem(CHAVE_VOLTAR, caminho)
  } catch {
    /* sem armazenamento: depois do login vai para Minha conta */
  }
}

/** devolve (e esquece) o caminho guardado; só aceita caminhos internos */
export function consumirVolta(): string | null {
  try {
    const c = localStorage.getItem(CHAVE_VOLTAR)
    localStorage.removeItem(CHAVE_VOLTAR)
    return c && c.startsWith('/') && !c.startsWith('//') ? c : null
  } catch {
    return null
  }
}
