import test from 'node:test'
import assert from 'node:assert/strict'
import xmlrpc from 'xmlrpc'
import contact from '../pages/api/contact.js'
import {maybeCreateOdooLead} from '../lib/odoo.js'
import {controllaCv, CV_MAX} from '../lib/cv.js'

Object.assign(process.env, {
  ODOO_ENABLED: 'true',
  ODOO_URL: 'https://demo.invalid:8443/erp/',
  ODOO_DB: 'prova',
  ODOO_USER: 'utente',
  ODOO_API_KEY: 'test',
  RESEND_API_KEY: 'test',
  CONTACT_TO: 'contatti@example.org',
  CONTACT_TO_ASSISTENZA: 'tecnici@example.org',
  RATE_LIMIT_MAX: '50',
})
const dati = {
  referente: 'Cliente',
  company: 'Locale',
  formContent: 'Prima & seconda',
  senderMail: 'demo@example.org',
  privacy: true,
  tel: '0801234567',
  indirizzo: 'Via Test 1',
}
const cv = {
  nome: 'Curriculum.pdf',
  dati: Buffer.from('%PDF-1.7\n').toString('base64'),
}
function ambiente(t, {mail = 200, crm = true} = {}) {
  const xml = [],
    posta = [],
    logs = []
  t.mock.method(console, 'error', s => logs.push(s))
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, 'https://api.resend.com/emails')
    posta.push(JSON.parse(opts.body))
    return Response.json({}, {status: mail})
  })
  t.mock.method(xmlrpc, 'createClient', () => {
    throw new Error('HTTP inatteso')
  })
  t.mock.method(xmlrpc, 'createSecureClient', opts => ({
    methodCall(method, params, cb) {
      xml.push({opts, method, params})
      if (!crm) cb(new Error('demo@example.org'))
      else cb(null, 42)
    },
  }))
  const invia = body =>
    contact(
      {body, method: 'POST', headers: {}},
      {
        status(code) {
          this.code = code
          return this
        },
        json() {
          return this.code
        },
      },
    )
  return {xml, posta, logs, invia}
}
test('Contatto commerciale: una email, poi un lead su HTTPS', async t => {
  const {xml, posta, invia} = ambiente(t)
  assert.equal(await invia(dati), 200)
  assert.equal(posta.length, 1)
  assert.equal(posta[0].to, 'contatti@example.org')
  assert.match(posta[0].html, /Prima &amp; seconda/)
  assert.deepEqual(
    xml.map(x => x.method),
    ['authenticate', 'execute_kw'],
  )
  assert.deepEqual(
    xml.map(x => x.opts.path),
    ['/erp/xmlrpc/2/common', '/erp/xmlrpc/2/object'],
  )
  assert.equal(xml[0].opts.port, '8443')
  assert.equal(xml[1].params[3], 'crm.lead')
  assert.equal(xml[1].params[4], 'create')
  assert.equal(xml[1].opts.signal, xml[0].opts.signal)
})
test('Il CRM richiede HTTPS', async t => {
  const {xml} = ambiente(t)
  const url = process.env.ODOO_URL
  try {
    process.env.ODOO_URL = 'http://demo.invalid'
    await assert.rejects(maybeCreateOdooLead(dati), /HTTPS/)
    assert.equal(xml.length, 0)
  } finally {
    process.env.ODOO_URL = url
  }
})
test('Assistenza, candidatura e prenotazione non entrano nel CRM', async t => {
  const {invia, xml, posta} = ambiente(t)
  for (const source of ['assistenza', 'candidatura', 'modal-prenotazione'])
    assert.equal(await invia({...dati, source, cv}), 200)
  assert.equal(posta[0].to, 'tecnici@example.org')
  assert.equal(posta[1].attachments[0].filename, 'Curriculum.pdf')
  assert.equal(xml.length, 0)
})
test('Consenso, recapiti e allegati obbligatori', async t => {
  const {invia, posta} = ambiente(t)
  for (const campo of [
    {privacy: false},
    {tel: '', senderMail: ''},
    {source: 'candidatura'},
    {source: 'assistenza', indirizzo: ''},
  ]) {
    assert.equal(await invia({...dati, ...campo}), 400)
  }
  assert.equal(posta.length, 0)
  assert.ok(
    controllaCv({...cv, dati: 'a'.repeat(Math.ceil(CV_MAX / 3) * 4 + 4)}).error,
  )
})
test('ID Odoo errati bloccano il CRM prima della connessione', async t => {
  const {xml} = ambiente(t)
  for (const key of ['ODOO_TAG_ID', 'ODOO_SOURCE_ID']) {
    const saved = process.env[key]
    try {
      for (const value of ['0', '-1', '14abc', '1.2', '2147483648', ' ']) {
        process.env[key] = value
        await assert.rejects(maybeCreateOdooLead(dati), new RegExp(key))
      }
    } finally {
      if (saved === undefined) delete process.env[key]
      else process.env[key] = saved
    }
  }
  assert.equal(xml.length, 0)
})
test('Se Resend non conferma non si crea il lead', async t => {
  const {invia, xml} = ambiente(t, {mail: 503})
  assert.equal(await invia(dati), 502)
  assert.equal(xml.length, 0)
})
test('Errore CRM dopo la mail: niente invio doppio e niente dati del cliente nei log', async t => {
  const {invia, posta, logs} = ambiente(t, {crm: false})
  assert.equal(await invia(dati), 200)
  assert.equal(posta.length, 1)
  assert.doesNotMatch(logs.join(''), /demo@example/)
})
