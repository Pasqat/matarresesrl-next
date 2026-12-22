import {test} from 'node:test'
import assert from 'node:assert/strict'
process.env.MAILCHIMP_API_KEY = 'test-us1'
process.env.MAILCHIMP_LIST_ID = 'demo'
process.env.NEXT_PUBLIC_PANNELLO_URL = 'http://cms.invalid'
const {default: subscribe} = await import('../pages/api/subscribe.js')
const {getEvents, getEvent} = await import('../lib/query/event.js')
const {datiPannello, invalidaElenchi} = await import('../lib/pannello.js')
function invio(t, risposte, method = 'POST') {
  const chiamate = []
  const log = []
  t.mock.method(console, 'error', s => log.push(s))
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    chiamate.push({
      method: options.method,
      body: options.body && JSON.parse(options.body),
    })
    const r = risposte.shift()
    if (r instanceof Error) throw r
    return Response.json(r[1], {status: r[0]})
  })
  const res = {
    setHeader() {},
    status(s) {
      this.code = s
      return this
    },
    json(body) {
      return {code: this.code, body, chiamate, log}
    },
  }
  return subscribe(
    {method, body: {email: 'demo@example.org', groupId: 'Ristorante'}},
    res,
  )
}
test('Newsletter: la lettura fallita non cancella i settori', async t => {
  const r = await invio(t, [[503, {}]])
  assert.equal(r.code, 500)
  assert.deepEqual(
    r.chiamate.map(c => c.method),
    ['GET'],
  )
})
test('Newsletter: nuova iscrizione da confermare e tag indisponibile', async t => {
  const r = await invio(t, [
    [404, {}],
    [200, {status: 'pending'}],
    new Error('demo@example.org'),
  ])
  assert.equal(r.code, 201)
  assert.match(r.body.message, /conferma/)
  assert.equal(r.chiamate[1].body.status_if_new, 'pending')
  assert.doesNotMatch(r.log.join(''), /demo@example/)
})
test('Newsletter: conserva i settori di chi è già iscritto', async t => {
  const r = await invio(t, [
    [200, {merge_fields: {MMERGE5: 'Bar'}}],
    [200, {status: 'subscribed'}],
    [200, {}],
  ])
  assert.equal(r.code, 201)
  assert.equal(r.chiamate[1].body.merge_fields.MMERGE5, 'Bar;Ristorante')
})
test('Newsletter: solo POST', async t => {
  const r = await invio(t, [], 'GET')
  assert.equal(r.code, 405)
  assert.equal(r.chiamate.length, 0)
})
test('Il salvataggio invalida la lista condivisa, le anteprime non vengono memorizzate', async t => {
  let n = 0
  const f = t.mock.method(globalThis, 'fetch', async () => Response.json(++n))
  assert.deepEqual(
    await Promise.all([datiPannello('articoli'), datiPannello('articoli')]),
    [1, 1],
  )
  invalidaElenchi(['articoli/prova'])
  assert.equal(await datiPannello('articoli'), 2)
  assert.equal(await datiPannello('anteprima/articoli/prova'), 3)
  assert.equal(await datiPannello('anteprima/articoli/prova'), 4)
  assert.equal(f.mock.calls.at(-1).arguments[1].cache, 'no-store')
})
test('Un workshop in corso resta nel calendario, con ora italiana e iscrizioni chiuse', async t => {
  t.mock.timers.enable({
    apis: ['Date'],
    now: Date.parse('2026-07-10T09:00:00Z'),
  })
  const evento = {
    slug: 'demo',
    title: 'Demo',
    startDate: '2026-07-10 10:00:00',
    endDate: '2026-07-10 12:00:00',
    startDateISO: '2026-07-10T10:00:00+02:00',
    endDateISO: '2026-07-10T12:00:00+02:00',
    content: 'testo',
  }
  t.mock.method(globalThis, 'fetch', async url =>
    Response.json(url.endsWith('/demo') ? evento : [evento]),
  )
  const dettaglio = await getEvent('demo')
  assert.equal(dettaglio.isFutureDate, false)
  assert.equal(dettaglio.inCorso, true)
  const lista = await getEvents()
  assert.equal(lista.futureEvent[0].fineISO, evento.endDateISO)
  assert.equal('content' in lista.futureEvent[0], false)
  t.mock.timers.tick(3600000)
  assert.equal((await getEvents()).pastEvent.length, 1)
})
const {default: anteprima} = await import('../pages/api/anteprima.js')
const {default: aggiorna} = await import('../pages/api/aggiorna.js')
test('Anteprima con scadenza residua e percorso della singola bozza', async t => {
  const query = {
    tipo: 'realizzazioni',
    slug: 'prova',
    firma: 'demo',
    scade: String(Math.floor(Date.now() / 1000) + 90),
  }
  t.mock.method(globalThis, 'fetch', async () => Response.json({slug: 'prova'}))
  let cookie, destinazione
  const res = {
    setHeader(k, v) {
      assert.equal(k, 'Cache-Control')
      assert.match(v, /no-store/)
    },
    setPreviewData(data, options) {
      cookie = {data, options}
    },
    redirect(status, path) {
      destinazione = [status, path]
    },
  }
  await anteprima({query}, res)
  assert.deepEqual(destinazione, [307, '/realizzazioni/prova'])
  assert.deepEqual(cookie.data, query)
  assert.ok(cookie.options.maxAge > 0 && cookie.options.maxAge <= 90)
})
test('Il pannello irraggiungibile non equivale a una bozza scaduta', async t => {
  const query = {
    tipo: 'articoli',
    slug: 'prova',
    firma: 'demo',
    scade: String(Math.floor(Date.now() / 1000) + 90),
  }
  const res = {
    setHeader() {},
    status(s) {
      return {send: () => s}
    },
  }
  const f = t.mock.method(globalThis, 'fetch', async () =>
    Response.json(null, {status: 500}),
  )
  assert.equal(await anteprima({query}, res), 503)
  assert.equal(await anteprima({query: {...query, scade: '1'}}, res), 401)
  assert.equal(f.mock.callCount(), 1)
})
test('Il webhook deduplica le pagine e segnala le rigenerazioni fallite', async t => {
  process.env.SEGRETO_AGGIORNAMENTO = 'z'.repeat(32)
  const viste = []
  const req = {
    method: 'POST',
    headers: {authorization: 'Bearer ' + process.env.SEGRETO_AGGIORNAMENTO},
    body: {voci: ['eventi/demo', 'eventi/demo', 'sito']},
  }
  t.mock.method(console, 'error', () => {})
  const res = {
    json: x => x,
    revalidate: async p => {
      viste.push(p)
      if (p === '/eventi/demo') throw new Error('test')
    },
  }
  assert.deepEqual(await aggiorna(req, res), {
    aggiornate: 4,
    fallite: ['/eventi/demo'],
  })
  assert.deepEqual(viste, [
    '/',
    '/eventi',
    '/eventi/demo',
    '/azienda',
    '/prodotti',
  ])
})
