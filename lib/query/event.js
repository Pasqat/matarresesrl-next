import {
  formatDate,
  getHour,
  isFutureDate,
  toSchemaOrgDate,
} from '../../actions/utils/formatDate.js'
import {datiPannello, eventoPannello} from '../pannello.js'

export async function getEvents() {
  const nodes = (await datiPannello('eventi')).map(eventoPannello)

  const now = Date.now()
  const pastEvent = []
  const futureEvent = []
  // Il CMS ordina per inizio decrescente. L'archivio non usa testi, immagini o dati SEO.
  for (const e of nodes) {
    const fineISO = e.endDateISO || toSchemaOrgDate(e.endDate || e.startDate)
    const futuro = Date.parse(fineISO) > now
    if (!futuro && pastEvent.length >= 6) continue
    const riga = {
      slug: e.slug,
      title: e.title,
      startDate: formatDate(e.startDate),
      endDate: formatDate(e.endDate),
    }
    if (futuro) futureEvent.push({...riga, fineISO})
    else pastEvent.push(riga)
  }
  return {pastEvent, futureEvent: futureEvent.reverse()}
}

export async function getEvent(slug) {
  const e = await datiPannello(`eventi/${encodeURIComponent(slug)}`)
  return e && conDate(eventoPannello(e))
}

function conDate(e) {
  return {
    ...e,
    startDate: formatDate(e.startDate),
    endDate: formatDate(e.endDate),
    startHour: getHour(e.startDate),
    endHour: getHour(e.endDate),
    startDateISO: e.startDateISO || toSchemaOrgDate(e.startDate),
    endDateISO: e.endDateISO || toSchemaOrgDate(e.endDate),
    organizers: {...e.organizers?.edges?.[0]?.node},
    isFutureDate: isFutureDate(e.startDateISO || e.startDate),
    inCorso:
      !isFutureDate(e.startDateISO || e.startDate) &&
      isFutureDate(e.endDateISO || e.endDate),
  }
}
