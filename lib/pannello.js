// Pannello Matarrese (X:/projects/matarrese-pannello, online su cms.matarrese.it).
// News, realizzazioni ed eventi vengono solo dal pannello (/dati/*): NEXT_PUBLIC_PANNELLO_URL
// è obbligatoria. Senza, chiusure e avviso spariscono e recensioni e marchi restano quelli di data/*.
// Pubblica perché avviso e chiusure si leggono anche dal browser.
import {percorsoVoce} from './archivi.mjs'
import {fetchWithRetry} from './fetchWithRetry.js'

export const PANNELLO_URL = process.env.NEXT_PUBLIC_PANNELLO_URL

// Gli elenchi (articoli, realizzazioni, eventi, sito) restano un minuto in memoria sul server: quando un
// crawler apre molte pagine non in cache, l'hosting condiviso del pannello non riceve una raffica di
// richieste pesanti (il sovraccarico portava le pagine oltre i 10 s di Vercel, errore 504).
const cache = new Map()

// Il webhook non deve rigenerare una pagina con l'elenco precedente al salvataggio.
export function invalidaElenchi(voci) {
  for (const voce of voci) cache.delete(String(voce).split('/')[0])
}

const DURATA_CACHE = 60_000

// Codici del vecchio costruttore di pagine di WordPress ([vc_row], [/vc_column]…) rimasti nei testi
// migrati: il pannello non li interpreta e il sito li mostrerebbe così come sono. Anche un codice
// tagliato a metà (riassunti accorciati a N caratteri) va via fino alla fine.
const CODICE_WP = /\[\/?vc_[^\]]*(?:\]|$)/g
export function senzaCodiciWP(v) {
  if (typeof v === 'string')
    return v.includes('[vc_') || v.includes('[/vc_')
      ? v.replace(CODICE_WP, '').replace(/<p>\s*<\/p>/g, '').replace(/ {2,}/g, ' ').trim()
      : v
  if (Array.isArray(v)) return v.map(senzaCodiciWP)
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, senzaCodiciWP(x)]))
  return v
}

export async function datiPannello(percorso) {
  if (!PANNELLO_URL) throw new Error('NEXT_PUBLIC_PANNELLO_URL non impostata')
  const elenco = typeof window === 'undefined' && !percorso.includes('/')
  const salvato = elenco && cache.get(percorso)
  if (salvato && Date.now() - salvato.quando < DURATA_CACHE) return salvato.dati
  const dati = (async () => {
    const r = await fetchWithRetry(
      `${PANNELLO_URL}/dati/${percorso}`,
      percorso.startsWith('anteprima/') ? {cache: 'no-store'} : undefined,
    )
    if (r.status === 404) return null
    if (!r.ok)
      throw new Error(`Pannello ${r.status} su /dati/${percorso.split('?')[0]}`)
    return senzaCodiciWP(await r.json())
  })()
  // si salva la promessa: richieste contemporanee aspettano la stessa risposta; un errore non resta in cache
  if (elenco) {
    cache.set(percorso, {quando: Date.now(), dati})
    dati.catch(() => {
      if (cache.get(percorso)?.dati === dati) cache.delete(percorso)
    })
  }
  return dati
}

const escape = s =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const testoSemplice = html =>
  String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

// Un evento del pannello nella forma di WordPress che le pagine già leggono
export function eventoPannello(e) {
  const descrizione =
    e.descrizioneSeo || testoSemplice(e.content).slice(0, 155) || e.title
  return {
    ...e,
    // le pagine trattano il titolo come HTML (WordPress lo dava codificato)
    title: escape(e.title),
    allDay: false,
    featuredImage: e.immagine
      ? {
          node: {
            mediaItemUrl: e.immagine.url,
            url800: e.immagine.url800 ?? null,
            altText: e.immagine.alt,
            width: e.immagine.width,
            height: e.immagine.height,
          },
        }
      : null,
    external_link: {link: e.linkEsterno || null},
    seo: {
      title: e.title,
      metaDesc: descrizione,
      opengraphTitle: e.title,
      opengraphDescription: descrizione,
      opengraphType: 'article',
      opengraphImage: e.immagine ? {sourceUrl: e.immagine.url} : null,
    },
  }
}

// --- Annunci di lavoro (/lavora-con-noi)

// null = un pannello senza la sezione annunci (404): nessuna posizione aperta
export const annunciPannello = async () => (await datiPannello('annunci')) || []

// Sede · impiego · contratto, saltando quello che l'annuncio non dice
export const dettagliAnnuncio = a =>
  [a.sede, a.impiegoNome, a.contratto].filter(Boolean).join(' · ')

export async function annuncioPannello(slug) {
  const a = await datiPannello(`annunci/${encodeURIComponent(slug)}`)
  if (!a) return null
  const descrizione =
    a.descrizioneSeo || testoSemplice(a.testo).slice(0, 155) || a.titolo
  const titolo = `${a.titolo}: lavora con noi`
  return {
    ...a,
    seo: {
      title: titolo,
      metaDesc: descrizione,
      opengraphTitle: titolo,
      opengraphDescription: descrizione,
      opengraphType: 'article',
      opengraphImage: null,
    },
  }
}

// Recensioni e marchi per le pagine: null senza pannello, così restano quelli di data/*
export async function vetrina() {
  if (!PANNELLO_URL) return {recensioni: null, marchi: null}
  const {recensioni, marchi} = await datiPannello('sito')
  return {recensioni, marchi}
}

// Con il pannello le pagine si rigenerano spesso: una modifica nel pannello si vede in pochi minuti
export const ogni = secondi => (PANNELLO_URL ? 300 : secondi)

// --- News e realizzazioni nella forma di WordPress che le pagine già leggono

const slugify = s =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[&'’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
// '2025-04-29T09:00' come lo dava WPGraphQL
const dataWP = d => (d ? `${d}:00` : null)
const immagineWP = img =>
  img
    ? {
        node: {
          sourceUrl: img.url,
          mediaItemUrl: img.url,
          // copia larga 800 px per schede e telefoni (null finché il pannello non l'ha creata)
          url800: img.url800 ?? null,
          altText: img.alt,
          mediaDetails: {width: img.width, height: img.height, sizes: []},
        },
      }
    : null
const termine = (nome, i) => ({
  id: slugify(nome),
  categoryId: nome,
  databaseId: i,
  name: nome,
  slug: slugify(nome),
})
// categorie o tag con il conteggio, come le liste di WPGraphQL
const conteggio = (voci, campo) => {
  const n = new Map()
  voci.forEach(v => v[campo].forEach(x => n.set(x, (n.get(x) || 0) + 1)))
  return [...n].map(([nome, count], i) => ({...termine(nome, i), count}))
}

function seoWP(v, testo) {
  const descrizione =
    v.seo?.descrizione || v.riassunto || testoSemplice(testo).slice(0, 155)
  const titolo = v.seo?.titolo || v.titolo
  return {
    title: titolo,
    metaDesc: descrizione,
    focuskw: v.seo?.parolaChiave || '',
    opengraphTitle: titolo,
    opengraphDescription: descrizione,
    opengraphType: 'article',
    // nessuna persona come autore: nei dati strutturati firma l'azienda
    opengraphAuthor: null,
    opengraphPublishedTime: dataWP(v.data),
    opengraphModifiedTime: dataWP(v.aggiornato),
    opengraphImage: v.immagine ? {sourceUrl: v.immagine.url} : null,
  }
}

function articoloWP(a) {
  return {
    id: a.slug,
    databaseId: a.slug,
    title: escape(a.titolo),
    slug: a.slug,
    excerpt: a.riassunto ? `<p>${escape(a.riassunto)}</p>` : '',
    date: dataWP(a.data),
    modified: dataWP(a.aggiornato),
    featuredImage: immagineWP(a.immagine),
  }
}

export async function articoliPannello() {
  const lista = await datiPannello('articoli')
  return {
    posts: lista.map(a => ({
      ...articoloWP(a),
      categories: a.categorie,
      tags: a.tag,
      inEvidenza: a.inEvidenza,
      settori: a.settori,
    })),
    categories: conteggio(lista, 'categorie'),
    tags: conteggio(lista, 'tag'),
  }
}

// Il cookie di anteprima identifica la singola bozza e contiene la firma del pannello.
export async function articoloPannello(slug, anteprima) {
  const a = await datiPannello(percorsoVoce('articoli', slug, anteprima))
  if (!a) return {post: null}
  return {
    post: {
      ...articoloWP(a),
      content: a.testo,
      categories: {edges: a.categorie.map((c, i) => ({node: termine(c, i)}))},
      tags: {nodes: a.tag.map(termine)},
      seo: seoWP(a, a.testo),
      faqs: a.faq.map(f => ({question: f.domanda, answer: f.risposta})),
      inBreve: a.inBreve || '',
      settori: a.settori,
      marchi: a.marchi,
      invito: a.invito,
      correlati: a.correlati,
      // firma unica: il nome dell'utente che ha scritto resta solo nel pannello
      autore: 'Redazione Matarrese',
    },
  }
}

// Gli articoli scelti a mano nel pannello, altrimenti tre della stessa categoria
// (categoryId qui è il nome della categoria)
export async function altriArticoliPannello(slug, categoria, correlati = []) {
  const lista = await datiPannello('articoli')
  const scelti = correlati
    .map(s => lista.find(a => a.slug === s))
    .filter(Boolean)
  const edges = (
    scelti.length
      ? scelti
      : lista.filter(a => a.slug !== slug && a.categorie.includes(categoria)).slice(0, 3)
  ).map(a => ({node: articoloWP(a)}))
  return {posts: {edges}}
}

// Anno del lavoro: campo `anno` del pannello (il pannello di prima lo dava tra i tag). Le pagine lo
// leggono dove WordPress metteva i tag, che per le realizzazioni servivano solo all'anno.
const anni = r => {
  const anno = r.anno ? String(r.anno) : (r.tag || []).find(t => /^(19|20)\d\d$/.test(t))
  return anno ? [anno] : []
}

function realizzazioneWP(r) {
  return {
    id: r.slug,
    databaseId: r.slug,
    title: escape(r.titolo),
    slug: r.slug,
    date: dataWP(r.data),
    featuredImage: immagineWP(r.immagine),
    // comune del locale (campo del pannello); null e non undefined, che getStaticProps rifiuta
    comune: r.comune || null,
  }
}

export async function realizzazioniPannello() {
  const lista = (await datiPannello('realizzazioni')).map(r => ({...r, anni: anni(r)}))
  return {
    projects: lista.map(r => ({
      ...realizzazioneWP(r),
      categories: r.categorie,
      tags: r.anni,
      portfolioCategories: {nodes: r.categorie.map(termine)},
    })),
    categories: conteggio(lista, 'categorie'),
    tags: conteggio(lista, 'anni'),
  }
}

export async function realizzazionePannello(slug, anteprima) {
  const r = await datiPannello(percorsoVoce('realizzazioni', slug, anteprima))
  if (!r) return null
  return {
    ...realizzazioneWP(r),
    // H1 con la parola chiave (campo facoltativo del pannello); elenchi e schede usano `title`
    titoloPagina: r.titoloPagina ? escape(r.titoloPagina) : null,
    content: r.testo,
    portfolioCategories: {edges: r.categorie.map((c, i) => ({node: termine(c, i)}))},
    portfolioTags: {edges: anni(r).map((t, i) => ({node: termine(t, i)}))},
    galleria: r.galleria.map(g => ({sourceUrl: g.url, altText: g.alt, id: g.url})),
    seo: seoWP(r, r.testo),
  }
}
