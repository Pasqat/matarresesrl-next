import '../styles/globals.css'
import '../styles/index.css'
import '../styles/revamp.css'
import '../styles/contact-modal.css'
import '../styles/cinema.css'
import Script from 'next/script'
import {useEffect, useState} from 'react'
import {useRouter} from 'next/router'
import * as fbq from '../lib/fpixel'
import * as gtag from '../lib/gtm'
import CookieConsent, {Cookies, getCookieConsentValue} from 'react-cookie-consent'

import ScrollToTop from '../components/ScrollToTop'
import SmoothScroll from '../components/SmoothScroll'
import PlausibleProvider from 'next-plausible'
import {SpeedInsights} from '@vercel/speed-insights/next'
import {Inter_Tight} from 'next/font/google'
import localFont from 'next/font/local'

// Display: Inter Tight compatto per i titoli; Newsreader corsivo per la seconda riga dei
// titoli a due tempi, numeri e date in evidenza (DESIGN.md; prima era Instrument Serif,
// troppo sottile da leggere). Editoriale: Newsreader dritto per storie e citazioni.
// Testo: Matter (styles/index.css).
const display = Inter_Tight({subsets: ['latin'], display: 'swap'})
// Newsreader in locale: il variabile latin di Google ridotto a peso 400-500 e opsz 16-72
// (i soli usati), 279 → 170 KiB per i due file. Rifarlo con fontTools instancer se servono altri pesi.
const accent = localFont({
  src: '../public/fonts/newsreader-corsivo.woff2',
  style: 'italic',
  weight: '400 500',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
})
// Newsreader serve solo a citazioni sotto la piega: niente corsivo e niente preload.
const editorial = localFont({
  src: '../public/fonts/newsreader.woff2',
  style: 'normal',
  weight: '400 500',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Times New Roman',
})

// Cookie CookieConsent: 'true' tutto, 'false' niente, 'statistiche' o 'marketing' una sola categoria
const consensiDa = v => ({
  statistiche: v === 'true' || v === 'statistiche',
  marketing: v === 'true' || v === 'marketing',
})
const valoreDi = ({statistiche, marketing}) =>
  statistiche && marketing ? 'true' : statistiche ? 'statistiche' : marketing ? 'marketing' : 'false'

// PageView a ogni pagina; ViewContent sulle pagine settore
const traccia = percorso => {
  fbq.pageview()
  const settore = percorso.match(/^\/settori\/([^/?#]+)/)
  if (settore) fbq.event('ViewContent', {content_name: settore[1], content_category: 'settore'})
}

function MyApp({Component, pageProps}) {
  const router = useRouter()
  // null = cookie non ancora letto, poi {statistiche, marketing}
  const [consensi, setConsensi] = useState(null)
  // Il banner è già nell'HTML del server (così compare subito, non dopo il JavaScript);
  // a chi ha già scelto lo nasconde prima del disegno lo script in _document.js
  const [sceltaFatta, setSceltaFatta] = useState(false)

  useEffect(() => {
    const valore = getCookieConsentValue()
    setConsensi(consensiDa(valore))
    setSceltaFatta(valore !== undefined)
  }, [])

  // navigazioni interne: senza script caricati sono no-op
  useEffect(() => {
    const handleRouteChange = url => {
      traccia(url)
      gtag.pageview(url)
    }
    router.events.on('routeChangeComplete', handleRouteChange)
    return () => router.events.off('routeChangeComplete', handleRouteChange)
  }, [router.events])

  // prima pagina: appena il pixel è montato (il suo <Script> gira prima di questo effetto)
  useEffect(() => {
    if (consensi?.marketing) traccia(window.location.pathname)
  }, [consensi])

  // Contact su telefono, email e WhatsApp; esclusi i «condividi» (mailto:? e wa.me/?)
  useEffect(() => {
    const suClic = e => {
      if (
        e.target.closest?.(
          'a[href^="tel:"], a[href^="mailto:"]:not([href^="mailto:?"]), a[href^="https://wa.me/"]:not([href^="https://wa.me/?"])',
        )
      )
        fbq.event('Contact')
    }
    document.addEventListener('click', suClic)
    return () => document.removeEventListener('click', suClic)
  }, [])

  const salvaScelte = e => {
    e.preventDefault()
    const dati = new FormData(e.currentTarget)
    const scelte = {statistiche: dati.has('statistiche'), marketing: dati.has('marketing')}
    Cookies.set('CookieConsent', valoreDi(scelte), {
      expires: 365,
      sameSite: 'lax',
      secure: window.location.protocol === 'https:',
    })
    setConsensi(scelte)
    setSceltaFatta(true)
  }

  return (
    <>
      <PlausibleProvider domain="www.matarrese.it">
        {/* Global Site Code Pixel - Facebook Pixel */}
        {consensi?.marketing && fbq.inProduzione() ? (
          <>
            <Script id="fb-pixel" strategy="afterInteractive">
              {`
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', ${fbq.FB_PIXEL_ID});
          `}
            </Script>
          </>
        ) : null}
        {/* GTM (e i tag che carica, es. LinkedIn) solo dopo il consenso, come in produzione:
            prima nessun cookie di terze parti. Il consenso di default segue le categorie scelte. */}
        {consensi?.statistiche || consensi?.marketing ? (
          <>
            <Script
              id="google-tag-manager"
              strategy="afterInteractive"
              src={`https://www.googletagmanager.com/gtag/js?id=${gtag.GTM_ID}`}
            />
            <Script id="gtag-init" strategy="afterInteractive">
              {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('consent', 'default', {
                'ad_storage': '${consensi.marketing ? 'granted' : 'denied'}',
                'ad_user_data': '${consensi.marketing ? 'granted' : 'denied'}',
                'ad_personalization': '${consensi.marketing ? 'granted' : 'denied'}',
                'analytics_storage': '${consensi.statistiche ? 'granted' : 'denied'}'
              });
              gtag('js', new Date());
              gtag('config', '${gtag.GTM_ID}');
            `}
            </Script>
          </>
        ) : null}
        <style
          dangerouslySetInnerHTML={{
            __html: `:root{--font-display:${display.style.fontFamily};--font-accent:${accent.style.fontFamily};--font-editorial:${editorial.style.fontFamily}}`,
          }}
        />
        <SmoothScroll />
        <Component {...pageProps} />
        <SpeedInsights />
        <ScrollToTop />
        <CookieConsent
          visible={sceltaFatta ? 'hidden' : 'show'}
          onAccept={() => {
            setConsensi({statistiche: true, marketing: true})
            setSceltaFatta(true)
          }}
          containerClasses="cookie-banner"
          enableDeclineButton
          onDecline={() => {
            setConsensi({statistiche: false, marketing: false})
            setSceltaFatta(true)
            return router.reload(window.location.pathname)
          }}
          declineButtonText="Declino"
          ariaDeclineLabel="Declino"
          ariaAcceptLabel="Accetto tutti i cookies"
          // acceptOnScroll
          // onAccept={() => {
          //   setIsCookieConsentAccept(true)
          //   return router.reload(window.location.pathname)
          // }}
          location="bottom"
          buttonText="Accetto tutti i cookies"
          style={{background: '#2B373B', fontSize: '1rem'}}
          buttonStyle={{
            background: '#DE7C00',
            color: '#fff',
            // fontSize: '16px',
          }}
          expires={365}
        >
          Questo sito web utilizza alcuni cookie per poter migliorare
          l&apos;esperienza dell&apos;utente.{' '}
          <a
            href="/cookie-policy"
            target="_blank"
            className="text-xs text-white"
          >
            Qui le info sui cookies utilizzati
          </a>
          <details className="cookie-scelte">
            <summary>Personalizza</summary>
            <form onSubmit={salvaScelte}>
              <label>
                <input type="checkbox" name="statistiche" /> Statistiche (Google Analytics)
              </label>
              <label>
                <input type="checkbox" name="marketing" /> Marketing (Meta Pixel, Google Ads, LinkedIn)
              </label>
              <button type="submit">Salva la scelta</button>
            </form>
          </details>
        </CookieConsent>
      </PlausibleProvider>
    </>
  )
}

export default MyApp
