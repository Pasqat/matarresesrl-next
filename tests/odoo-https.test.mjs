import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createServer} from 'node:https'
import {once} from 'node:events'
import {mkdtempSync, readFileSync, rmSync, existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setDefaultCACertificates, getCACertificates} from 'node:tls'
import {maybeCreateOdooLead} from '../lib/odoo.js'

// Test di trasporto senza credenziali reali. Il trust store cambia solo nel processo del test.
test('Odoo via TLS locale: autenticazione, creazione, rifiuto e risposta incompleta', async t => {
  const openssl = existsSync('C:/Program Files/Git/usr/bin/openssl.exe')
    ? 'C:/Program Files/Git/usr/bin/openssl.exe'
    : 'openssl'
  const dir = mkdtempSync(join(tmpdir(), 'odoo-https-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  try {
    execFileSync(
      openssl,
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=IP:127.0.0.1',
        '-keyout',
        'key.pem',
        '-out',
        'cert.pem',
      ],
      {cwd: dir, stdio: 'pipe'},
    )
  } catch (e) {
    if (e.code === 'ENOENT') return t.skip('OpenSSL non installato')
    throw e
  }
  const cert = readFileSync(join(dir, 'cert.pem'), 'utf8')
  const ca = getCACertificates()
  const calls = []
  let replies = []
  const server = createServer(
    {cert, key: readFileSync(join(dir, 'key.pem'))},
    async (req, res) => {
      let xml = ''
      req.setEncoding('utf8')
      for await (const chunk of req) xml += chunk
      calls.push({path: req.url, xml, tls: req.socket.encrypted})
      const reply = replies.shift()
      res.setHeader('content-type', 'text/xml')
      if (reply === 'stall') {
        res.write('<?xml version="1.0"?><methodResponse>')
        return
      }
      res.end(
        '<?xml version="1.0"?><methodResponse><params><param><value>' +
          reply +
          '</value></param></params></methodResponse>',
      )
    },
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    setDefaultCACertificates(ca)
    server.closeAllConnections()
    server.close()
  })
  Object.assign(process.env, {
    ODOO_ENABLED: 'true',
    ODOO_URL: 'https://127.0.0.1:' + server.address().port + '/erp/',
    ODOO_DB: 'prova',
    ODOO_USER: 'redazione',
    ODOO_API_KEY: 'solo-test',
    ODOO_TAG_ID: '14',
    ODOO_SOURCE_ID: '11',
  })
  const dati = {
    referente: 'Cliente & Figli',
    senderMail: '',
    tel: '0801234567',
    company: '',
    formContent: 'Caffè e tè <prova>',
  }
  await assert.rejects(maybeCreateOdooLead(dati), /authenticate/)
  assert.equal(calls.length, 0)
  setDefaultCACertificates([cert])
  replies = ['<int>37</int>', '<int>123</int>']
  await maybeCreateOdooLead(dati)
  assert.deepEqual(
    calls.map(c => c.path),
    ['/erp/xmlrpc/2/common', '/erp/xmlrpc/2/object'],
  )
  assert.ok(calls.every(c => c.tls))
  assert.match(calls[0].xml, /<methodName>authenticate/)
  assert.match(calls[1].xml, /<methodName>execute_kw/)
  assert.match(calls[1].xml, /crm\.lead/)
  assert.ok(calls[1].xml.includes('<![CDATA[Caffè e tè <prova>]]>'))
  assert.ok(calls[1].xml.includes('<![CDATA[Cliente & Figli]]>'))
  replies = ['<boolean>0</boolean>']
  await assert.rejects(maybeCreateOdooLead(dati), /auth failed/)
  assert.equal(calls.length, 3)
  replies = ['<int>37</int>', '<boolean>0</boolean>']
  await assert.rejects(maybeCreateOdooLead(dati), /create lead failed/)
  assert.equal(calls.length, 5)
  replies = ['<boolean>1</boolean>']
  await assert.rejects(maybeCreateOdooLead(dati), /auth failed/)
  assert.equal(calls.length, 6)
  replies = ['<int>37</int>', '<string>123</string>']
  await assert.rejects(maybeCreateOdooLead(dati), /create lead failed/)
  assert.equal(calls.length, 8)
  await t.test('Risposta parziale in creazione, timeout senza ritentare', {
    timeout: 9000,
  }, async () => {
    replies = ['<int>37</int>', 'stall']
    await assert.rejects(maybeCreateOdooLead(dati), /timeout durante execute_kw/)
    assert.equal(calls.length, 10)
  })
})
