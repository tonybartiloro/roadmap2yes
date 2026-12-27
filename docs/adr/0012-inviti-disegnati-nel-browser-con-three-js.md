# ADR-0012 — Inviti disegnati nel browser con three.js: scene come funzioni del tempo, nessun file sul server, carta ferma di ripiego

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-23 | architect (proposta); sviluppatore (Gate A e Gate B, 2026-12-22) | FEAT-2026-026 (`.adf/features/FEAT-2026-026/plan.md`, §3) | — |

## Context
- L'invito deve essere animato (circa 10 secondi), con i nomi di ogni destinatario dentro l'animazione, in tre stili per il matrimonio e tre per il party, ciascuno in quattro colori (24 combinazioni).
- I nomi sono dati di persone che non usano l'app (ADR-0002). Lo sviluppatore ha chiesto di poter rivedere ogni invito **com'è stato mandato**, e che nessun file con i nomi stia sul server (BR12).
- Il piano gratuito di Supabase dà 1 GB di spazio e 5 GB di traffico al mese; il prototipo ha prodotto video di circa 5 MB e GIF di 1-2 MB per ogni gruppo, e circa 200 video da 5 MB riempirebbero da soli il giga.
- Il prototipo era già fatto con three.js e girava a 60 fps sul telefono dello sviluppatore. Le scene Fioritura e Fedi originali superavano i 3 lampeggi al secondo (6 e 10 misurati): il requisito è non superarne 3.
- Vincoli: tutto gratuito, nessun servizio nuovo, intestazioni e CSP della pagina pubblica invariati, la pagina deve restare usabile senza JavaScript e con "riduci movimento".

## Decision
1. **Si disegna nel browser.** Pagina, anteprima (e, nelle uscite seguenti, video, GIF e archivio) nascono tutti da un solo dato di partenza, `InviteContent`, con three.js. Non si crea, non si conserva e non si serve nessun file con i nomi.
2. **Le scene sono funzioni pure del tempo.** Ogni scena espone `update(t, time, camera)`; il motore (`createStage`) disegna un istante qualunque, quindi lo stesso codice serve pagina, anteprima e fotogrammi di prova. Un solo stage vivo per pagina; `dispose` libera tutto, contesto compreso.
3. **Carta ferma di ripiego.** Ogni invito ha anche una versione HTML/CSS e SVG nello stesso stile e colori, con testo vero. Subentra con "riduci movimento", senza WebGL o con WebGL perso, senza JavaScript, se l'animazione non parte entro 5 secondi dal tocco su "Apri", o se la qualità scende sotto 20 fps all'ultimo gradino. Il livello sta in un confine d'errore: se cade restano le risposte.
4. **Caricamento pigro.** Motore e la sola scena scelta si caricano con `import()` in un effetto, dopo che la busta è visibile. Il primo caricamento della pagina porta solo il piccolo player. Un controllo dopo la build (`check:invite`) tiene motore e scene a 180 KB gzip al massimo (230 fino al 2026-12-26, quando il conto comprendeva anche i file della coppia) e fuori dal primo caricamento; i caratteri dell'invito (`next/font`, `preload: false`) a 130 KB latin al massimo.
5. **Qualità adattiva.** Una media su 1 secondo: sotto 28,5 fps scende di un gradino (densità 2, 1,5, 1, poi senza bagliore).
6. **Limite sui lampeggi.** Al massimo **2,5 al secondo** in ogni colore, misurati sui fotogrammi veri da `check:flashes` (richiede una GPU, quindi in locale). Fioritura e Fedi sono state rese più calme del prototipo.
7. **Identità stabile degli stili.** Un id di stile o di colore pubblicato non si toglie e non cambia significato: gli inviti già mandati si ridisegnano sempre allo stesso modo.
8. **Superficie pubblica invariata.** L'anteprima è l'animazione viva e non un `<video>`; nessun worker, nessuna risorsa di terzi.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Video e GIF creati e conservati su Supabase Storage | l'invitato scarica un file semplice | nomi dentro file sul server; spazio e traffico del piano gratuito; contro BR12 |
| Anteprima come `<video>` | nessun motore sulla pagina | serve un file, con i nomi dentro; CSP da allargare |
| Una sola versione, solo animata | meno codice | senza WebGL o con "riduci movimento" l'invitato non vedrebbe nulla di leggibile |

## Consequences
- **Positive:**
  - nessun file con i nomi, nessuna cancellazione da fare: "Elimina definitivamente" toglie i dati e l'invito sparisce;
  - lo stesso invito per pagina, anteprima e, dopo, video ed email;
  - chi non ha WebGL o preferisce meno movimento vede un invito leggibile, gli stessi contenuti.
- **Negative:**
  - three.js è una dipendenza in più (`three` 0.180.0) e il codice del motore pesa circa 200 KB gzip;
  - il risultato dipende dal telefono: la qualità scende, e come ultima scelta si passa alla carta ferma;
  - le scene 3D si giudicano a occhio (`invite:sheet`) e con una GPU vera: la CI non le vede.
- **Più difficile:**
  - cambiare lo stile di un invito pubblicato (gli id restano);
  - aggiungere uno stile: va nei 24 colori, nel test di contrasto, nella carta ferma e in `check:flashes`.

## Compliance
- `check:invite`, `check:fonts` dopo la build, in CI.
- `check:flashes` e `invite:sheet`: prima di ogni rilascio che cambia una scena, sul computer di chi la cambia.
- Unit: scene (funzioni pure, istanti fissi), qualità, strato dell'invitato con ripiego, contrasto ≥ 4,5:1 sulle 24 combinazioni.
- Review: ogni scena nuova passa dal giudizio del designer sull'ultimo fotogramma.
