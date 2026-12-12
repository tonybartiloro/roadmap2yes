# FEAT-2026-014 — Logo e favicon (R-12): UX/UI design

<!-- Aggiornato 2026-12-12: scelta Proposta 4 "Le fedi" e nuovi punti di inserimento. Anteprima: proposte/index.html (sezione "Proposta 4 — finale"). -->

## Logo scelto
Proposta 4 "Le fedi": due anelli intrecciati con un brillante, più la scritta "roadmap2yes" disegnata a tracciati (nessun font). Versione finale in `proposte/logo-4-finale.svg` (completo, 206x48) e `proposte/mark-4-finale.svg` (segno 64x64). Ritocchi: scritta più piena (tratto 2,6), anelli tratto 6 nel segno, brillante sull'anello destro, segno centrato. Tutto `currentColor`. Le altre proposte restano in `proposte/` solo come archivio.

Regole d'uso: altezza minima del logo completo 24 px (sotto, solo il segno); segno minimo 16 px; spazio libero attorno = altezza di un anello; mai deformare, mai due colori.

## Colore sui temi
- In pagina: `currentColor`. Area loggata e pagine pubbliche: `text-primary` (verde Giardino `#43573f`/`#a9c3a5` scuro, ecc.). Pagina RSVP: `text-muted-foreground`, per non competere con i nomi.
- Fuori pagina (favicon, icone di sistema) i temi non si vedono: colore fisso Giardino. Email: un PNG per tema (sotto). In alto contrasto il logo in pagina diventa `CanvasText` (segue `currentColor`).

## Favicon e icone
- `icon.svg` con `prefers-color-scheme` interno: segno `#43573f` in chiaro, `#a9c3a5` in scuro, sfondo trasparente. `favicon.ico` 32x32 di riserva, colore fisso.
- `apple-touch-icon` 180x180: fondo pieno `#43573f`, segno `#fbf7f0`, senza trasparenza e senza angoli arrotondati (li fa il sistema).
- Manifest: 192 e 512 `any` (come sopra); 512 `maskable`: fondo pieno, segno ridotto a ~60% del lato per stare nel cerchio di sicurezza (80%). Verificato in anteprima: il segno intero a 104/180 px tocca il bordo del cerchio, quindi per la maschera va ridotto (~0,8).
- Leggibile a 16 px (verificato in anteprima): anelli e brillante restano distinti.

## Area loggata: intestazione piccola (nuova)
`src/app/(app)/layout.tsx`: un `<header>` sopra `<main>`, uguale su tutte le pagine (Percorso, Invitati, Budget, Scelte, Regali, Altro e sotto-pagine, guida).
- Contenuto: solo il logo (altezza 24 px, decorativo), in un link a `/` (Home) con nome accessibile "roadmap2yes, home". Non è un titolo (`h1` resta quello della pagina, nessun `h2` aggiunto).
- Misure: altezza 44 px (area di tocco del link >= 44 px), stessa colonna e stesso margine laterale di `main` (px-4 mobile, md:px-8, `md:pl-20 lg:pl-56`). Il `pt-6` di `main` scende a `pt-3`: l'`h1` scende di ~32 px.
- Non sticky: scorre via con la pagina (la barra in basso è già fissa e lo spazio verticale su telefono è poco). Su PWA a schermo intero: `padding-top: env(safe-area-inset-top)` (serve `viewport-fit=cover`; da verificare nel layout radice).
- Desktop (md/lg, con il rail a sinistra): stessa intestazione nella colonna dei contenuti, allineata a sinistra (il rail non cambia). Proposta alternativa, scartata per rischio: logo in cima al rail.
- Con `PercorsoHeader` (e altre testate di pagina): non lo sostituisce né si fonde; è sopra, più piccola e senza testo oltre il nome, quindi nessun doppione di titolo. Stampa: `print:hidden`.
- Stati: statico, nessun caricamento/errore; se l'SVG non c'è resta il testo `APP_NAME`. Larghezza/altezza fisse, senza spostamenti di layout.

## Pagina di risposta invitati
`src/features/rsvp/public/RsvpHeader.tsx` (vista aperta e chiusa): il logo completo sopra l'`h1`, 24 px, `text-muted-foreground`, senza link, a sinistra, `mb-4` prima dei nomi. Nomi e data restano i protagonisti (30 px, font del tema). Usa il tema del matrimonio (cookie): il logo prende il colore smorzato di quel tema. La vecchia indicazione "nessun segno nella pagina RSVP" cade: il logo c'è come intestazione, `role="img"` con nome "roadmap2yes" (non decorativo, perché è il solo posto in cui l'invitato legge il nome dell'app).

## Pagine pubbliche e Altro > Info
- `PublicShell.tsx:18`: logo 28 px al posto di `APP_NAME`, `text-primary`, senza link (come oggi). Nome accessibile "roadmap2yes".
- Altro > Info: logo 32 px decorativo (`aria-hidden`) accanto al nome; il nome in testo resta e dà il nome accessibile. Senza link.
- Pagine HTML statiche (servizio non raggiungibile ecc.): logo inline (SVG in stringa, 28 px) nell'intestazione esistente, colore `--primary` di Giardino chiaro e scuro dal loro CSS; nessun file esterno; nome accessibile "roadmap2yes".

## Email
`src/lib/email/templates/layout.ts` (email dell'app): riga in cima alla carta, sopra il titolo, a sinistra. Le email di Supabase Auth sono fuori da questa feature (R-16).
- Un PNG trasparente per ogni tema (12), 280x66 (2x), mostrato a 140x33 (`width`/`height` espliciti), nel colore primario chiaro del tema del matrimonio; tema assente o non approvato: Giardino. URL assoluto sul dominio dell'app (non allegato).
- La palette dell'email (sfondo, pulsante, titolo) resta Giardino fino a R-16: solo il logo segue il tema.
- `alt="roadmap2yes"` con stile inline (Georgia grassetto, 15 px, colore primario del tema): con le immagini bloccate si legge il nome, la riga non collassa.
- Il nome in fondo resta. Email solo chiare (`color-scheme: light`); nei client che forzano lo scuro il rischio è noto, da accettare.

## Testo alternativo
Logo che identifica la pagina (accesso, pubbliche, RSVP, HTML statiche): "roadmap2yes"; intestazione loggata: link "roadmap2yes, home" con logo decorativo; Info: logo decorativo, il nome lo dà il testo. SVG con `role="img"` e `<title>`; non ripetere lo stesso nome due volte vicino. Segno da solo nella scheda: nessun testo (lo dà `<title>`).

## Accessibilità e responsive
- Link logo: focus visibile (anello del tema), area di tocco >= 44 px (il link riempie i 44 px dell'intestazione).
- Contrasto: tutti i colori vengono da `--primary`/`--muted-foreground`, già verificati per i 12 temi x chiaro/scuro (grafica >= 3:1; il logo con scritta fine usa `--primary`, non il grigio smorzato, tranne in RSVP dove il nome è anche altrove).
- 320 px: logo completo 24 px = ~100 px di larghezza, mai a capo; schermo largo: stessa misura (non ingrandire).

## Decisioni (confermate al gate B)
Link del logo loggato a `/` (Home); intestazione non fissa, 44 px, nella colonna dei contenuti; email con logo del tema (PNG per tema, in locale/test resta il testo `alt`); email Auth a R-16.

## Controlli visivi di accettazione (F3)
- [ ] Logo in accesso e pagine pubbliche, chiaro e scuro, almeno 3 temi, a 320 e 1280 px; senza link.
- [ ] Intestazione loggata su Percorso, Invitati, Budget, Scelte, Regali, Altro e una sotto-pagina: 44 px, link "roadmap2yes, home" a `/`, non titolo, `h1` ancora in alto, nulla coperto dalla barra in basso, stampa senza intestazione; desktop con rail.
- [ ] Pagina RSVP (aperta e chiusa) a 320 px: logo piccolo smorzato sopra i nomi, tema del matrimonio, nomi protagonisti.
- [ ] Altro > Info (logo decorativo accanto al nome) e una pagina HTML statica (logo inline, chiaro e scuro).
- [ ] Email dell'app: logo del tema del matrimonio (Giardino se assente) in cima, con immagini bloccate si legge "roadmap2yes", nessuno spostamento.
- [ ] Favicon in scheda a 16 px (chiara/scura) e SVG; apple-touch 180 e maskable 512 senza ritagli; nessun 404 per le icone.
- [ ] Nome accessibile corretto (una volta sola), nessuna risorsa esterna oltre al PNG dell'email.
