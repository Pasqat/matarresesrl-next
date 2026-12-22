// Archivio a rivista (styles/cinema.css, .cin-rivista): gruppi da cinque, uno grande e quattro
// attorno. Tutte le voci restano nell'HTML; a schermo se ne vedono `visibili`.
import Image from 'next/image'
import Link from 'next/link'

// Le schede piccole sono larghe al massimo metà griglia su tablet e un
// quarto su desktop. Conserviamo l'originale per le grandi e gli schermi densi.
const mobile = '(max-width: 800px)'
const schedaPiccola = `${mobile}, (max-width: 1920px) and (max-resolution: 1.5dppx)`

export default function GrigliaRivista({items, visibili = items.length}) {
  return (
    <ul className="cin-rivista">
      {items.map((it, i) => (
        <li key={it.href} hidden={i >= visibili}>
          <Link href={it.href}>
            {it.image?.src && (
              <picture>
                {it.image.small && (
                  <source
                    media={i % 5 === 0 ? mobile : schedaPiccola}
                    srcSet={it.image.small}
                  />
                )}
                <Image
                  src={it.image.src}
                  alt={it.image.alt || ''}
                  fill
                  // la prima di ogni gruppo da cinque occupa metà riga
                  sizes={
                    i % 5 === 0
                      ? '(min-width: 1024px) 50vw, 100vw'
                      : '(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw'
                  }
                />
              </picture>
            )}
            <span className="cin-rivista__scrim" />
            {/* div e h3: un titolo non può stare dentro uno span */}
            <div className="cin-rivista__testo">
              {it.meta && <span className="cin-rivista__meta">{it.meta}</span>}
              <h3
                className="cin-rivista__titolo"
                dangerouslySetInnerHTML={{__html: it.title}}
              />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}
