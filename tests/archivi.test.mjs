import test from 'node:test'
import assert from 'node:assert/strict'
import {
  primaPagina,
  schedeNews,
  schedaProgetto,
  percorsoVoce,
} from '../lib/archivi.mjs'
import {filterPosts} from '../actions/utils/blog.js'

const elenco = Array.from({length: 8}, (_, i) => ({
  slug: String(i),
  title: 'Ristorante ' + i,
  featuredImage: {
    node: {mediaItemUrl: 'grande', url800: 'piccola', altText: 'Sala'},
  },
}))
test('La notizia in evidenza può essere fuori dalle prime cinque', () => {
  for (let i = -1; i < elenco.length; i++) {
    const posts = elenco.map((p, index) => ({...p, inEvidenza: i === index}))
    const {featured, ultimi, inPrimaPagina} = primaPagina(posts)
    const tutte = [
      featured,
      ...ultimi,
      ...posts.filter(p => !inPrimaPagina.has(p.slug)),
    ]
    assert.equal(featured, posts[Math.max(i, 0)])
    assert.equal(new Set(tutte).size, posts.length)
    assert.equal(tutte.length, posts.length)
  }
  assert.equal(primaPagina([]).inPrimaPagina.size, 0)
  assert.deepEqual(primaPagina(elenco.slice(0, 1)).ultimi, [])
})
test('Immagini di copertina, schede, fallback e contenuti senza foto', () => {
  const posts = schedeNews([
    ...elenco,
    {featuredImage: {node: {mediaItemUrl: 'originale'}}},
    {},
  ])
  assert.equal(posts[0].featuredImage.node.mediaItemUrl, 'grande')
  assert.equal(posts[1].featuredImage.node.mediaItemUrl, 'piccola')
  assert.equal(posts.at(-2).featuredImage.node.mediaItemUrl, 'originale')
  assert.equal(posts.at(-1).featuredImage, null)
  assert.equal(schedaProgetto(elenco[0]).image.small, 'piccola')
  assert.equal(schedaProgetto({}).image, null)
})
test('Il comune è ricercabile anche insieme al titolo', () => {
  const voce = {...elenco[0], comune: 'Monopoli'}
  assert.deepEqual(filterPosts([voce, ...elenco], 'ristorante  monopoli'), [
    voce,
  ])
})
test('La firma di anteprima segue solo il contenuto scelto', () => {
  const a = {tipo: 'articoli', slug: 'news', scade: '123', firma: 'demo'}
  assert.equal(
    percorsoVoce('articoli', 'news', a),
    'anteprima/articoli/news?scade=123&firma=demo',
  )
  assert.equal(percorsoVoce('articoli', 'altro', a), 'articoli/altro')
  assert.equal(percorsoVoce('realizzazioni', 'news', a), 'realizzazioni/news')
  assert.equal(percorsoVoce('articoli', 'news', null), 'articoli/news')
})
