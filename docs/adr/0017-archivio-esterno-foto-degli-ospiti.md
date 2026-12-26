# ADR-0017 — Foto degli ospiti: archivio esterno collegato dalla coppia, invio dal browser, anteprime in cache condivisa

| Status   | Date                                                             | Deciders                                                                                       | Related feature                                       | Supersedes                                                                                 |
| -------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| accepted | 2026-12-25 (accettata alla chiusura della release 1, 2026-12-26) | architect (proposta); sviluppatore (servizi, ordine e pubblicazione senza account, 2026-12-25) | FEAT-2026-035 (`.adf/features/FEAT-2026-035/plan.md`) | — (cambia ADR-0001 dove dice "nessun object storage esterno"; estende ADR-0003 e ADR-0010) |

## Context

- Gli ospiti mandano foto e video senza account. Servono decine di GB, tutto gratuito: Supabase free dà 1 GB, Vercel Hobby 10 GB al mese di traffico fra CDN e funzioni, oltre i quali può mettere in pausa **tutta l'app**.
- Lo sviluppatore ha scelto Google Drive, Cloudflare R2 e Backblaze B2 insieme, collegati dall'app, in un solo ordine per foto e video.
- L'invio dal browser è documentato per R2 e B2, **non per Drive**. Drive non ha nemmeno indirizzi firmati per la lettura.
- Il progetto vieta le cache condivise dei dati degli utenti (`eslint.config.mjs`, `src/proxy.ts`).
- Il repository è pubblico e il segreto `RSVP_LINK_SECRET` esiste già in produzione.

## Decision

1. **I file stanno nei servizi della coppia, il database tiene solo le righe.** Un'interfaccia unica (`src/lib/storage/`) nasconde le differenze. L'ordine Drive, R2, B2 è scritto in un solo posto, in SQL.
2. **Decide il server, manda il browser, controlla il server.** Una funzione SQL riserva lo spazio sotto lock e sceglie il servizio. Il browser riceve indirizzi per un solo file. Alla fine il server chiede al servizio dimensione e primi byte: quello che dice il browser non conta.
3. **Drive ha due strade.** Diretta, o a pezzi di 4 MiB attraverso il nostro server. Sceglie la prova fatta al collegamento, il risultato è salvato per servizio; un singolo file può ripiegare. La seconda strada ha un tetto di 5 GB in 30 giorni.
4. **La prova nell'app è la prova vera.** Un servizio si usa solo dopo che un file di prova è stato mandato dal browser in due parti, riletto e cancellato. Ogni errore ha un codice breve nostro, mai il testo del servizio.
5. **Segreti come in ADR-0010**: stessa cifratura, etichetta `r2y-photo-storage:v1`, codice d'accesso, nessun grant sulla colonna. La chiave principale di Backblaze si usa una volta e non si salva. Il token breve di Google resta in memoria.
6. **Pagina pubblica come in ADR-0003**: indirizzo derivato, solo l'hash nel database, funzioni solo per `service_role`. Chi carica è un cookie casuale del telefono, di cui si salva l'hash. L'IP conta solo per gli indirizzi sbagliati e per un tetto alto di telefoni nuovi: molti ospiti sullo stesso Wi-Fi sono normali.
7. **Ottavo e nono ambito della chiave segreta** (il settimo è in ADR-0010): `src/features/photos/public-rpc.ts` e `src/features/photos/service-store.ts`, solo RPC.
8. **Gli indirizzi dei dati (`/foto/dati/*`) restano fuori dal proxy**, che raddoppierebbe il traffico contato e metterebbe `no-store`. Ogni rotta controlla da sé biglietto firmato o cookie, e l'origine.
9. **Cache condivisa solo per le anteprime e i pezzi di video, dall'uscita 2.** Indirizzo firmato, uguale per tutti, a scadenza. Anteprime: un'ora. Pezzi di video: sei ore. Mai pagine, elenchi, nomi od originali. Nell'uscita 1 le anteprime sono `private`.
10. **I video su Drive si guardano a pezzi di 4 MiB dalla cache della CDN**, così la funzione li legge una volta per regione e non una per ospite. Sopra i tetti (8 GB dalle funzioni, 60 GB guardati, in 30 giorni) resta l'immagine ferma.
11. **CSP più larga solo dove si carica**: `/foto/*` e la pagina della prova, sempre aperte come documento intero.

## Alternatives considered

| Option                                    | Pros                              | Cons                                                                    |
| ----------------------------------------- | --------------------------------- | ----------------------------------------------------------------------- |
| Supabase Storage                          | già nel progetto                  | 1 GB, 50 MB per file, traffico in comune col database                   |
| Tutto attraverso il nostro server         | una strada, niente CORS           | 10 GB al mese per tutta l'app: basta una serata                         |
| Un solo servizio                          | molto meno codice                 | contro la scelta dello sviluppatore; meno spazio e nessuna via d'uscita |
| Ordine diverso per i video                | si guardano con indirizzi firmati | respinto dallo sviluppatore (P9)                                        |
| File di Drive pubblici per chi ha il link | visione semplice                  | nessuna scadenza, nome del servizio nella pagina                        |
| Copia leggera fatta dal telefono          | meno traffico                     | invio doppio, lento, non provato su iPhone                              |
| SDK ufficiali                             | meno codice nostro                | dipendenze pesanti per una decina di chiamate                           |

## Consequences

- **Stato di rilascio:** la release 1 usa Google Drive e Backblaze B2. Cloudflare R2 (ordine 2) è rinviato alla release 3: le cifre di spazio e di traffico che lo contano valgono da allora. Il solo ordine già in SQL è Drive, R2, B2.
- **Positive:** spazio gratuito di 15 GB su Drive e 10 GB su Backblaze, senza R2 (circa 25 GB con R2 in più); gli originali restano della coppia; se un servizio si ferma si passa al successivo; nessuna dipendenza nuova; spento finché non si collega qualcosa.
- **Negative:**
  - persone anonime scrivono nell'app: chi ha l'indirizzo del QR può riempire lo spazio finché la coppia non ferma o cambia il codice;
  - nessun antivirus: gli originali non si aprono mai dentro le nostre pagine;
  - una foto nascosta resta nella cache fino a un'ora per chi ne aveva già l'indirizzo (sei ore un pezzo di video);
  - i tetti sono conteggi nostri, non garanzie dei servizi;
  - chi guarda il traffico del telefono può capire il servizio (P8 del brief).
- **Più difficile:**
  - ruotare `RSVP_LINK_SECRET` spegne anche questi servizi (vanno ricollegati) e il QR non si può più mostrare: va cambiato;
  - Drive vede solo i file creati dallo stesso progetto Google: con un progetto nuovo i vecchi non tornano;
  - un servizio nuovo richiede connettore, guida, codici e CSP.

## Nota del 2026-12-26, uscita 2 (proposta, da confermare dallo sviluppatore)

Cambia i punti 9 e 10; il resto vale.

- **Un giorno, non una o sei ore.** Anteprime della galleria e pezzi di video hanno un indirizzo uguale per tutti che cambia alle 04:00 UTC e scade due ore dopo: al massimo 26 ore. Con un'ora la sola griglia di 150 ospiti potrebbe superare i 20 GB al mese. Una foto nascosta o eliminata sparisce dalla galleria al caricamento successivo; chi ne aveva già l'indirizzo può riaprirlo fino alla scadenza.
- **Nessuno può aggirare la cache:** parametri, `Range`, `Authorization`, `HEAD` e percorsi scritti in altro modo sono rifiutati prima di leggere; al massimo 8 letture al giorno per indirizzo.
- **Tetti:** galleria e pezzi insieme 4,5 GB in 30 giorni (2 GB, senza pezzi, se Drive passa dal nostro server), pezzi 2,5 GB; dalla CDN 40 GB di video di Drive guardati e 30 GB di miniature date dall'elenco (stima: i colpi della cache non si vedono). Ogni giorno al massimo metà del mese, due terzi per Backblaze; un solo indirizzo al massimo un giorno ogni 30. Il totale dalle funzioni resta 8 GB, quello degli ospiti 6 GB.
- **Video com'erano:** gli ospiti ricevono il file originale, con il luogo se c'è; le foto no.
- **Link personale** (estende ADR-0003): lo stesso token apre anche `/foto/{token}`, solo con la raccolta accesa e almeno un sì. Il telefono è legato alla persona scelta finché il link la copre.
- **Spenti alla pubblicazione:** la galleria e i video di Drive si accendono dopo una prova su telefoni veri.

## Compliance

- pgTAP: chiavi chiuse, nessun grant ad `anon` e `service_role` sulle tabelle, telefono A che non tocca i file di B, limiti in gara.
- Unit e integration con un servizio finto: firma sugli esempi pubblicati, due strade per Drive, nessun segreto negli errori, tipo falso cancellato.
- ESLint `ADMIN_ALLOWED_SCOPES` e test sul sorgente dei due ambiti; il divieto di `use cache` resta.
- Acceptance: CSP larga solo sui due percorsi; dall'uscita 2 `s-maxage` solo su anteprime e pezzi di video.
- Giro di sicurezza a ogni modifica di `src/lib/storage/`, dei biglietti, delle RPC `photo_*` o della CSP.

## Nota del 2026-12-26, uscita 3 (proposta, da confermare dallo sviluppatore)

Il punto 1 vale anche per Cloudflare R2, collegato come secondo spazio. Tre punti in più, da confermare:

- **Lettura diretta degli originali da "Scarica tutto".** Il browser della coppia legge i file: da Cloudflare e Backblaze con un indirizzo firmato di un'ora per file; da Google Drive con un token breve (un'ora) dell'ambito `drive.file`, ricavato dal collegamento di Drive già fatto. Il server lo dà a chi può scrivere, solo in un gruppo che contiene file di Drive; non lo conserva e non lo registra. Non si revoca mai, perché revocarlo revoca anche il permesso di lungo periodo. Il piano prevedeva un passo "Comincia" con una nuova richiesta a Google: nel codice non c'è (da confermare con lo sviluppatore). È un'eccezione al punto 2 per la sola lettura, e vale solo per chi può scrivere. Scartati: passare dal nostro server (15 GB al mese contro 8 totali), file pubblici con link, una chiave che legge solo (Google non ne ha una per "solo i file di questa app"), e "Apri la cartella su Google Drive" come sola via. Se Google rifiuta la lettura diretta di un file, i file di Drive vanno nell'elenco dei mancanti, "uno alla volta".
- **Cloudflare R2 senza versioni.** `remove` è una sola cancellazione per nome, mai una versione memorizzata. Il tetto di 9,5 GB è un conto nostro: Cloudflare non ha limite di spesa, e dal 2027-01-01 le nuove iscrizioni pagano 0,0185 dollari per GB al mese oltre la parte gratuita. Le richieste rifiutate e scadute non sono fatturate; la parte da verificare è nel riferimento di Cloudflare.
- **Nessuna copia dei video di Drive su Cloudflare (R3-1).** Per spostare un file tra servizi i byte passerebbero dalle nostre funzioni, e lo spostamento è fuori dal mandato. Cloudflare riceve solo i caricamenti nuovi, dopo Drive e prima di Backblaze.

Restano da fare, prima di accendere: la revisione di sicurezza su `directRead`, `downloadBatch`, indirizzo di Cloudflare e policy (To be confirmed: esito).
