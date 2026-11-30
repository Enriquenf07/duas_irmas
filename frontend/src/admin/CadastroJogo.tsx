import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, ApiError, post } from '../lib/api'
import { useAdminAuth } from './auth'
import Campo from './Campo'
import EnviarFoto from './EnviarFoto'
import { focarPrimeiroErro, formatarCentavos, parsePreco, semErros, slugify } from './util'

type Categoria = { id: string; nome: string }
type JogoAPI = {
  id: string
  nome: string
  slug: string
  editora: string
  categoria_id: string
  descricao: string
  jogadores_min: number | null
  jogadores_max: number | null
  duracao_minutos: number | null
  idade_minima: number | null
  conteudo: string[]
  preco_centavos: number
  preco_de_centavos: number | null
  estoque: number
  destaque: boolean
  capa_url: string
  capa_alt: string
  status: 'rascunho' | 'publicado'
}

const NOVA = '__nova'

const inicial = {
  nome: '',
  slug: '',
  editora: '',
  categoria: '',
  categoriaNova: '',
  descricao: '',
  jogadoresMin: '',
  jogadoresMax: '',
  duracao: '',
  idade: '',
  conteudo: '',
  preco: '',
  precoDe: '',
  estoque: '0',
  destaque: false,
  capaUrl: '',
  capaAlt: '',
  status: 'rascunho' as 'rascunho' | 'publicado',
}

type Form = typeof inicial

const linhas = (t: string) =>
  t
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

const inteiro = (t: string) => (t.trim() === '' ? null : Number.parseInt(t, 10))
const texto = (n: number | null) => (n == null ? '' : String(n))

// nome do campo no formulário → chave de erro devolvida pelo backend
const chaveErro: Partial<Record<keyof Form, string>> = {
  capaUrl: 'capa_url',
  capaAlt: 'capa_alt',
  categoriaNova: 'categoria',
  preco: 'preco_centavos',
  precoDe: 'preco_de_centavos',
  jogadoresMin: 'jogadores',
  jogadoresMax: 'jogadores',
  duracao: 'duracao_minutos',
  idade: 'idade_minima',
}

export default function CadastroJogo() {
  const { id } = useParams()
  const editando = Boolean(id)
  const { expirou } = useAdminAuth()

  const [f, setF] = useState<Form>(inicial)
  const [slugManual, setSlugManual] = useState(editando)
  const [slugOriginal, setSlugOriginal] = useState('')
  const [statusOriginal, setStatusOriginal] = useState('')
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [carregando, setCarregando] = useState(editando)
  const [naoEncontrado, setNaoEncontrado] = useState(false)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [erroGeral, setErroGeral] = useState('')
  const [salvo, setSalvo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [criado, setCriado] = useState<{ id: string; nome: string; slug: string; status: string } | null>(null)
  // prévia só carrega ao sair do campo (e não a cada letra digitada)
  const [previa, setPrevia] = useState<{ url: string; status: 'ok' | 'erro' | 'carregando' } | null>(null)
  const topo = useRef<HTMLHeadingElement>(null)

  // depois de um envio com erros, leva o foco ao primeiro campo com problema
  const [tentativa, setTentativa] = useState(0)
  useEffect(() => {
    if (tentativa > 0) focarPrimeiroErro()
  }, [tentativa])

  const carregarCategorias = () =>
    api<{ categorias: Categoria[] }>('/api/v1/admin/categorias').then((r) => {
      setCategorias(r.categorias)
      return r.categorias
    })

  useEffect(() => {
    carregarCategorias().catch((e) => e instanceof ApiError && e.status === 401 && expirou())
  }, [expirou])

  // o botão de envio só aparece se o R2 estiver configurado no backend
  const [uploadHabilitado, setUploadHabilitado] = useState(false)
  useEffect(() => {
    api<{ habilitado: boolean }>('/api/v1/admin/uploads')
      .then((r) => setUploadHabilitado(r.habilitado))
      .catch(() => setUploadHabilitado(false))
  }, [])

  // modo edição: carrega o jogo
  useEffect(() => {
    if (!id) return
    setCarregando(true)
    api<JogoAPI>(`/api/v1/admin/jogos/${id}`)
      .then((j) => {
        setF({
          nome: j.nome,
          slug: j.slug,
          editora: j.editora,
          categoria: j.categoria_id,
          categoriaNova: '',
          descricao: j.descricao,
          jogadoresMin: texto(j.jogadores_min),
          jogadoresMax: texto(j.jogadores_max),
          duracao: texto(j.duracao_minutos),
          idade: texto(j.idade_minima),
          conteudo: j.conteudo.join('\n'),
          preco: formatarCentavos(j.preco_centavos),
          precoDe: j.preco_de_centavos ? formatarCentavos(j.preco_de_centavos) : '',
          estoque: String(j.estoque),
          destaque: j.destaque,
          capaUrl: j.capa_url,
          capaAlt: j.capa_alt,
          status: j.status,
        })
        setSlugOriginal(j.slug)
        setStatusOriginal(j.status)
        setPrevia(j.capa_url ? { url: j.capa_url, status: 'carregando' } : null)
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) expirou()
        else setNaoEncontrado(true)
      })
      .finally(() => setCarregando(false))
  }, [id, expirou])

  useEffect(() => {
    document.title = `${editando ? 'Editar jogo' : 'Novo jogo'} · Painel Duas Irmãs`
  }, [editando])

  function set<K extends keyof Form>(campo: K, valor: Form[K]) {
    setSalvo('')
    setF((atual) => {
      const novo = { ...atual, [campo]: valor }
      if (campo === 'nome' && !slugManual) novo.slug = slugify(valor as string)
      return novo
    })
    const chave = chaveErro[campo] ?? campo
    setErros((e) => semErros(e, chave, ...(campo === 'nome' && !slugManual ? ['slug'] : [])))
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setErros({})
    setErroGeral('')
    setSalvo('')

    // conferências que só o navegador consegue fazer (texto → número)
    const locais: Record<string, string> = {}
    const preco = parsePreco(f.preco)
    const precoDe = f.precoDe.trim() ? parsePreco(f.precoDe) : null
    const estoque = inteiro(f.estoque)
    if (f.preco.trim() && preco == null) locais.preco_centavos = 'Valor inválido. Ex.: 349,90'
    if (f.precoDe.trim() && precoDe == null) locais.preco_de_centavos = 'Valor inválido. Ex.: 399,90'
    if (estoque == null || Number.isNaN(estoque)) locais.estoque = 'Informe quantas unidades há em estoque (0 se nenhuma).'
    for (const [campo, chave] of [
      ['jogadoresMin', 'jogadores'],
      ['jogadoresMax', 'jogadores'],
      ['duracao', 'duracao_minutos'],
      ['idade', 'idade_minima'],
    ] as const) {
      if (f[campo].trim() && Number.isNaN(inteiro(f[campo]))) locais[chave] = 'Use só números.'
    }
    if (Object.keys(locais).length) {
      setErros(locais)
      setTentativa((t) => t + 1)
      return
    }

    setEnviando(true)
    const dados = {
      nome: f.nome,
      slug: f.slug,
      editora: f.editora,
      categoria_id: f.categoria && f.categoria !== NOVA ? f.categoria : '',
      categoria_nova: f.categoria === NOVA ? f.categoriaNova : '',
      descricao: f.descricao,
      jogadores_min: inteiro(f.jogadoresMin),
      jogadores_max: inteiro(f.jogadoresMax),
      duracao_minutos: inteiro(f.duracao),
      idade_minima: inteiro(f.idade),
      conteudo: linhas(f.conteudo),
      preco_centavos: preco ?? 0,
      preco_de_centavos: precoDe,
      estoque,
      destaque: f.destaque,
      capa_url: f.capaUrl,
      capa_alt: f.capaAlt,
      status: f.status,
    }
    try {
      if (editando) {
        await api(`/api/v1/admin/jogos/${id}`, { method: 'PUT', body: JSON.stringify(dados) })
        setSlugOriginal(f.slug)
        setStatusOriginal(f.status)
        setSalvo(
          f.status === 'publicado'
            ? 'Alterações salvas. A loja já mostra a versão nova.'
            : 'Alterações salvas. O jogo continua como rascunho e não aparece na loja.',
        )
        if (f.categoria === NOVA) {
          // a categoria nova agora existe: recarrega e seleciona
          const cs = await carregarCategorias()
          const nova = cs.find((c) => c.nome.toLowerCase() === f.categoriaNova.trim().toLowerCase())
          setF((a) => ({ ...a, categoria: nova?.id ?? '', categoriaNova: '' }))
        }
        topo.current?.focus()
      } else {
        const r = await post<{ id: string }>('/api/v1/admin/jogos', dados)
        setCriado({ id: r.id, nome: f.nome, slug: f.slug, status: f.status })
      }
      window.scrollTo({ top: 0 })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return expirou()
      if (err instanceof ApiError && err.status === 422) {
        setErros(err.campos)
        setTentativa((t) => t + 1)
      } else {
        setErroGeral(err instanceof ApiError ? err.message : 'Não foi possível salvar. Tente novamente.')
        topo.current?.focus()
      }
    } finally {
      setEnviando(false)
    }
  }

  function novoJogo() {
    setF(inicial)
    setSlugManual(false)
    setCriado(null)
    setPrevia(null)
    carregarCategorias().catch(() => undefined)
  }

  if (carregando) return <p className="adm-carregando">Carregando jogo…</p>

  if (naoEncontrado) {
    return (
      <section className="adm-pagina">
        <div className="adm-alerta">
          <p>Jogo não encontrado. Ele pode ter sido removido ou o link está incorreto.</p>
          <Link className="btn btn-primario" to="/painel/jogos">
            Ver todos os jogos
          </Link>
        </div>
      </section>
    )
  }

  if (criado) {
    return (
      <section className="adm-pagina">
        <div className="adm-sucesso" role="status">
          <p className="eyebrow">Jogo cadastrado</p>
          <h1>{criado.nome}</h1>
          <p>
            {criado.status === 'publicado'
              ? 'O jogo já está à venda na loja.'
              : 'O jogo foi salvo como rascunho e ainda não aparece na loja. Publique quando estiver pronto.'}
          </p>
          <div className="adm-acoes">
            {criado.status === 'publicado' && (
              <a className="btn btn-primario" href={`/jogos/${criado.slug}`} target="_blank" rel="noopener">
                Ver na loja
              </a>
            )}
            <button type="button" className="btn btn-contorno-escuro" onClick={novoJogo}>
              Cadastrar outro jogo
            </button>
            <Link className="btn btn-contorno-escuro" to={`/painel/jogo/${criado.id}`}>
              Continuar editando
            </Link>
          </div>
        </div>
      </section>
    )
  }

  const slugMudou = editando && f.slug !== slugOriginal

  return (
    <section className="adm-pagina">
      <header className="adm-pagina-cabecalho">
        {editando && (
          <Link className="adm-voltar" to="/painel/jogos">
            ← Todos os jogos
          </Link>
        )}
        <h1 ref={topo} tabIndex={-1}>
          {editando ? 'Editar jogo' : 'Novo jogo'}
        </h1>
        <p>Campos marcados como opcionais podem ficar em branco e ser preenchidos depois.</p>
      </header>

      {salvo && (
        <p className="adm-alerta adm-alerta-ok" role="status">
          {salvo}
        </p>
      )}
      {(erroGeral || Object.keys(erros).length > 0) && (
        <p className="adm-alerta adm-alerta-erro" role="alert">
          {erroGeral || 'Revise os campos destacados.'}
        </p>
      )}

      <form onSubmit={onSubmit} noValidate className="adm-form">
        {/* ---------- Identificação ---------- */}
        <fieldset className="adm-bloco">
          <legend>Identificação</legend>

          <Campo rotulo="Nome do jogo" erro={erros.nome}>
            <input value={f.nome} onChange={(e) => set('nome', e.target.value)} required />
          </Campo>

          <Campo
            rotulo="Endereço da página"
            dica={
              <>
                Aparece no link: …/jogos/<strong>{f.slug || 'catan'}</strong>
              </>
            }
            erro={erros.slug}
          >
            <input
              value={f.slug}
              onChange={(e) => {
                setSlugManual(true)
                set('slug', slugify(e.target.value) + (e.target.value.endsWith('-') ? '-' : ''))
              }}
              required
            />
          </Campo>
          {slugMudou && statusOriginal === 'publicado' && (
            <p className="adm-aviso">
              Este jogo já está publicado. Mudar o endereço faz links antigos (enviados por WhatsApp, Instagram
              etc.) pararem de funcionar.
            </p>
          )}

          <div className="adm-linha">
            <Campo rotulo="Editora" opcional>
              <input value={f.editora} onChange={(e) => set('editora', e.target.value)} placeholder="Ex.: Devir" />
            </Campo>
            <Campo rotulo="Categoria" opcional erro={erros.categoria}>
              <select value={f.categoria} onChange={(e) => set('categoria', e.target.value)}>
                <option value="">Sem categoria</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
                <option value={NOVA}>+ Criar nova categoria…</option>
              </select>
            </Campo>
          </div>
          {f.categoria === NOVA && (
            <Campo rotulo="Nome da nova categoria">
              <input
                value={f.categoriaNova}
                onChange={(e) => set('categoriaNova', e.target.value)}
                placeholder="Ex.: Cooperativo, Família, Estratégia"
                autoFocus
              />
            </Campo>
          )}
        </fieldset>

        {/* ---------- Venda ---------- */}
        <fieldset className="adm-bloco">
          <legend>Preço e estoque</legend>
          <div className="adm-linha adm-linha-3">
            <Campo rotulo="Preço de venda (R$)" erro={erros.preco_centavos}>
              <input inputMode="decimal" value={f.preco} onChange={(e) => set('preco', e.target.value)} placeholder="349,90" />
            </Campo>
            <Campo rotulo="Preço “de” (R$)" opcional dica="Aparece riscado, para promoções." erro={erros.preco_de_centavos}>
              <input inputMode="decimal" value={f.precoDe} onChange={(e) => set('precoDe', e.target.value)} placeholder="399,90" />
            </Campo>
            <Campo rotulo="Unidades em estoque" erro={erros.estoque} dica="Baixa sozinho a cada pedido.">
              <input inputMode="numeric" value={f.estoque} onChange={(e) => set('estoque', e.target.value)} />
            </Campo>
          </div>
          <label className="adm-opcao">
            <input type="checkbox" checked={f.destaque} onChange={(e) => set('destaque', e.target.checked)} />
            <span>
              <strong>Destaque</strong>
              <small>Aparece primeiro na página inicial e no catálogo.</small>
            </span>
          </label>
        </fieldset>

        {/* ---------- Sobre o jogo ---------- */}
        <fieldset className="adm-bloco">
          <legend>Sobre o jogo</legend>
          {erros.jogadores && <p className="adm-erro">{erros.jogadores}</p>}
          <div className="adm-linha">
            <Campo rotulo="Mínimo de jogadores" opcional>
              <input inputMode="numeric" value={f.jogadoresMin} onChange={(e) => set('jogadoresMin', e.target.value)} />
            </Campo>
            <Campo rotulo="Máximo de jogadores" opcional>
              <input inputMode="numeric" value={f.jogadoresMax} onChange={(e) => set('jogadoresMax', e.target.value)} />
            </Campo>
          </div>
          <div className="adm-linha">
            <Campo rotulo="Duração da partida (minutos)" opcional erro={erros.duracao_minutos}>
              <input inputMode="numeric" value={f.duracao} onChange={(e) => set('duracao', e.target.value)} placeholder="60" />
            </Campo>
            <Campo rotulo="Idade mínima" opcional erro={erros.idade_minima}>
              <input inputMode="numeric" value={f.idade} onChange={(e) => set('idade', e.target.value)} placeholder="10" />
            </Campo>
          </div>
          <Campo rotulo="Descrição" opcional dica="Como se joga e para quem é. Pule uma linha entre parágrafos.">
            <textarea rows={6} value={f.descricao} onChange={(e) => set('descricao', e.target.value)} />
          </Campo>
          <Campo rotulo="O que vem na caixa" opcional dica="Um item por linha.">
            <textarea
              rows={5}
              value={f.conteudo}
              onChange={(e) => set('conteudo', e.target.value)}
              placeholder={'1 tabuleiro\n95 cartas de recurso\nManual em português'}
            />
          </Campo>
        </fieldset>

        {/* ---------- Foto ---------- */}
        <fieldset className="adm-bloco">
          <legend>Foto da caixa</legend>
          <div className="adm-linha adm-linha-foto">
            <div>
              {uploadHabilitado && (
                <EnviarFoto
                  onExpirou={expirou}
                  onEnviada={(url) => {
                    set('capaUrl', url)
                    setPrevia({ url, status: 'carregando' })
                  }}
                />
              )}
              <Campo
                rotulo={uploadHabilitado ? 'Ou cole o endereço da foto' : 'Endereço da foto'}
                opcional={f.status !== 'publicado'}
                dica="Link https:// da imagem. Obrigatória para publicar."
                erro={erros.capa_url}
              >
                <input
                  type="url"
                  value={f.capaUrl}
                  onChange={(e) => set('capaUrl', e.target.value)}
                  onBlur={() => {
                    const url = f.capaUrl.trim()
                    setPrevia(url.startsWith('https://') ? { url, status: 'carregando' } : null)
                  }}
                  placeholder="https://"
                />
              </Campo>
              <Campo
                rotulo="Descrição da foto"
                opcional={!f.capaUrl}
                dica="Descreva a imagem para quem usa leitor de tela."
                erro={erros.capa_alt}
              >
                <input
                  value={f.capaAlt}
                  onChange={(e) => set('capaAlt', e.target.value)}
                  placeholder="Ex.: Caixa do jogo Catan, com ilustração de uma ilha"
                />
              </Campo>
            </div>
            <div className="adm-foto-previa">
              {previa && previa.status !== 'erro' && (
                <img
                  key={previa.url}
                  src={previa.url}
                  alt=""
                  onLoad={() => setPrevia((p) => p && { ...p, status: 'ok' })}
                  onError={() => setPrevia((p) => p && { ...p, status: 'erro' })}
                />
              )}
              {!previa && <span aria-hidden="true">Prévia da foto</span>}
              {previa?.status === 'erro' && (
                <span className="adm-erro" role="alert">
                  Não foi possível carregar a imagem. Confira o endereço.
                </span>
              )}
            </div>
          </div>
        </fieldset>

        {/* ---------- Publicação ---------- */}
        <fieldset className="adm-bloco">
          <legend>Publicação</legend>
          <div className="adm-opcoes" role="radiogroup">
            <label className="adm-opcao">
              <input type="radio" name="status" checked={f.status === 'rascunho'} onChange={() => set('status', 'rascunho')} />
              <span>
                <strong>Rascunho</strong>
                <small>{editando ? 'Tira o jogo da loja.' : 'Salva sem aparecer na loja.'}</small>
              </span>
            </label>
            <label className="adm-opcao">
              <input
                type="radio"
                name="status"
                checked={f.status === 'publicado'}
                onChange={() => set('status', 'publicado')}
              />
              <span>
                <strong>Publicado</strong>
                <small>À venda na loja imediatamente.</small>
              </span>
            </label>
          </div>
        </fieldset>

        <div className="adm-rodape-form">
          <button type="submit" className="btn btn-primario" disabled={enviando}>
            {enviando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Salvar jogo'}
          </button>
        </div>
      </form>
    </section>
  )
}
