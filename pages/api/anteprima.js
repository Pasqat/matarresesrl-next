// Anteprima di una bozza del pannello: il pannello firma il link, qui si chiede a lui di verificarlo
// leggendo la bozza; se risponde, si apre la pagina in modalità anteprima (preview di Next).
import {PANNELLO_URL, datiPannello} from '../../lib/pannello.js'

const PAGINE = {articoli: '/news/', realizzazioni: '/realizzazioni/'}

export default async function anteprima(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  const {tipo, slug, scade, firma} = req.query
  if (
    !PANNELLO_URL ||
    ![tipo, slug, scade, firma].every(v => typeof v === 'string') ||
    !Object.hasOwn(PAGINE, tipo) ||
    !/^[a-z0-9_-]+$/.test(slug) ||
    !/^\d+$/.test(scade)
  )
    return res.status(400).send('Anteprima non valida')
  const residuo = Number(scade) - Math.floor(Date.now() / 1000)
  if (residuo <= 0)
    return res
      .status(401)
      .send('Link di anteprima scaduto: riaprilo dal pannello')
  const bozza = await datiPannello(
    `anteprima/${tipo}/${slug}?scade=${encodeURIComponent(
      scade,
    )}&firma=${encodeURIComponent(firma)}`,
  ).catch(() => undefined)
  if (bozza === undefined)
    return res.status(503).send('Pannello non disponibile. Riprova tra poco.')
  if (!bozza || Number(scade) <= Date.now() / 1000)
    return res
      .status(401)
      .send('Link di anteprima scaduto: riaprilo dal pannello')
  res.setPreviewData(
    {tipo, slug, scade, firma},
    {maxAge: Math.min(3600, Number(scade) - Math.floor(Date.now() / 1000))},
  )
  res.redirect(307, PAGINE[tipo] + slug)
}
