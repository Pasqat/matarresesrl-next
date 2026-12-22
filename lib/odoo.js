/**
 * Try to create a lead in Odoo via XML-RPC
 * Uses env vars:
 * - ODOO_URL: Odoo XML-RPC endpoint (e.g. https://odoo.example.com)
 * - ODOO_DB: Database name
 * - ODOO_USER: Username
 * - ODOO_API_KEY: API key
 */
import xmlrpc from 'xmlrpc'

// Gli interi XML-RPC i4 sono firmati a 32 bit.
const validId = id => Number.isInteger(id) && id > 0 && id <= 2147483647

function configuredId(key, fallback) {
  const value = process.env[key]
  if (!value) return fallback
  const id = Number(value)
  if (!/^\d+$/.test(value) || !validId(id))
    throw new Error(`Odoo: ${key} non valido`)
  return id
}

export async function maybeCreateOdooLead({
  referente,
  senderMail,
  tel,
  company,
  formContent,
  // source non più usato
}) {
  if (process.env.ODOO_ENABLED !== 'true') return

  const url = process.env.ODOO_URL // e.g. https://odoo.example.com
  const db = process.env.ODOO_DB
  const user = process.env.ODOO_USER
  const apiKey = process.env.ODOO_API_KEY

  if (!url || !db || !user || !apiKey) {
    throw new Error('Odoo non configurato')
  }

  // xmlrpc sceglie il trasporto in base al costruttore, anche se l'URL è HTTPS.
  if (!URL.canParse(url)) throw new Error('URL Odoo non valido')
  const base = new URL(url)
  if (
    base.protocol !== 'https:' ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  )
    throw new Error('Odoo richiede un URL HTTPS senza credenziali o parametri')
  const prefix = base.pathname.replace(/\/+$/, '').replace(/\/jsonrpc$/, '')
  const tagId = configuredId('ODOO_TAG_ID', 14)
  const sourceId = configuredId('ODOO_SOURCE_ID', 11)
  const signal = AbortSignal.timeout(5000)
  const client = service =>
    xmlrpc.createSecureClient({
      host: base.hostname,
      port: base.port || 443,
      path: `${prefix}/xmlrpc/2/${service}`,
      signal,
    })
  const common = client('common')
  const object = client('object')

  // Un solo termine per entrambe le chiamate, anche se il parser resta in attesa.
  function xmlrpcCall(client, method, params) {
    return new Promise((resolve, reject) => {
      const timeout = () => reject(new Error(`Odoo: timeout durante ${method}`))
      if (signal.aborted) return timeout()
      signal.addEventListener('abort', timeout, {once: true})
      const finish = (err, value) => {
        signal.removeEventListener('abort', timeout)
        if (signal.aborted) timeout()
        else if (err) reject(new Error(`Odoo: errore durante ${method}`))
        else resolve(value)
      }
      try {
        client.methodCall(method, params, finish)
      } catch {
        // Anche gli errori sincroni di serializzazione possono contenere dati personali.
        finish(true)
      }
    })
  }

  // Authenticate
  const uid = await xmlrpcCall(common, 'authenticate', [db, user, apiKey, {}])
  if (!validId(uid)) {
    throw new Error('Odoo auth failed')
  }

  const leadVals = {
    name: `Siteweb LEAD ${referente}`,
    contact_name: referente,
    email_from: senderMail,
    phone: tel || false,
    description: formContent,
    partner_name: company || false,
    tag_ids: [[6, 0, [tagId]]],
    source_id: sourceId,
  }
  const leadId = await xmlrpcCall(object, 'execute_kw', [
    db,
    uid,
    apiKey,
    'crm.lead',
    'create',
    [leadVals],
  ])
  if (!validId(leadId)) {
    throw new Error('Odoo create lead failed')
  }
}
