export function primaPagina(posts) {
  const featured = posts.find(p => p.inEvidenza) ?? posts[0]
  const ultimi = posts.filter(p => p !== featured).slice(0, 4)
  const inPrimaPagina = new Set(ultimi.map(p => p.slug))
  if (featured) inPrimaPagina.add(featured.slug)
  return {featured, ultimi, inPrimaPagina}
}

// Solo i campi usati dalla griglia e dalla ricerca. La copertina grande resta a piena risoluzione.
export function schedeNews(posts) {
  const {featured} = primaPagina(posts)
  return posts.map(p => {
    const foto = p.featuredImage?.node
    const piccola = p !== featured && foto?.url800
    return {
      slug: p.slug,
      title: p.title,
      excerpt: p.excerpt,
      date: p.date,
      categories: p.categories,
      tags: p.tags,
      inEvidenza: p.inEvidenza,
      featuredImage: foto
        ? {
            node: {
              mediaItemUrl: piccola || foto.mediaItemUrl,
              altText: foto.altText,
            },
          }
        : null,
    }
  })
}

export function schedaProgetto({
  slug,
  title,
  categories,
  tags,
  comune,
  featuredImage,
}) {
  const foto = featuredImage?.node
  return {
    slug,
    title,
    categories,
    tags,
    comune,
    image: foto
      ? {src: foto.mediaItemUrl, small: foto.url800 ?? null, alt: foto.altText}
      : null,
  }
}

// Il cookie di anteprima accompagna anche le visite alle altre pagine del sito.
export function percorsoVoce(tipo, slug, anteprima) {
  const percorso = `${tipo}/${encodeURIComponent(slug)}`
  if (!anteprima || anteprima.tipo !== tipo || anteprima.slug !== slug)
    return percorso
  const query = new URLSearchParams({
    scade: anteprima.scade,
    firma: anteprima.firma,
  })
  return `anteprima/${percorso}?${query}`
}
