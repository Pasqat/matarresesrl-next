# Matarrese srl website

![](/public/img/readmemd.jpg)

Il sito usa Next.js con Pages Router e Tailwind CSS. I contenuti arrivano dal CMS PHP tramite `lib/pannello.js`.

## Sviluppo e verifiche

Usa Node 24 e pnpm. Installa con `pnpm install --frozen-lockfile`. Parti da `.env.local.example` per configurare il CMS di prova e imposta `ODOO_ENABLED=false` in locale. Non usare credenziali reali per i test.

- `pnpm dev` avvia il sito su http://localhost:3000.
- `pnpm test` controlla archivi, anteprime, eventi e integrazioni simulate.
- `pnpm lint` verifica il codice.
- `pnpm exec next build` verifica il sito senza eseguire il postbuild che riscrive sitemap e robots.txt.

La rigenerazione immediata richiede lo stesso valore in `SEGRETO_AGGIORNAMENTO` e nel campo `segreto_aggiornamento` del CMS. Non usare il prefisso `NEXT_PUBLIC_` per questo segreto.

## Odoo Integration

Per abilitare la sincronizzazione dei lead/contatti su Odoo, configura queste
variabili in `.env.local`:

- `ODOO_ENABLED=true` – Abilita la sync Odoo.
- `ODOO_URL` – URL HTTPS del tuo Odoo (es: `https://your-odoo-domain.com`).
- `ODOO_DB` – Nome del database Odoo.
- `ODOO_USER` – Email dell’utente Odoo.
- `ODOO_API_KEY` – API key generata su Odoo (la password non è più usata).

**Nota:** Il sistema usa XML-RPC per la creazione dei lead. Il tag
`sitoweb-form` viene assegnato automaticamente tramite ID 14 (modificare in caso
di necessità).

Assicurati che l’utente e la API key abbiano i permessi per creare lead
(`crm.lead`) nel database Odoo.
