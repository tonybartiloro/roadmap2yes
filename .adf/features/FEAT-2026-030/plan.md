# FEAT-2026-030 — Pagina Inviti rifatta e "Manda una prova": piano

| Requisiti | Design | Taglia | Stato |
|---|---|---|---|
| `brief.md` | `design.md` (approvato) | M | approvato, 2026-12-24 |

Percorsi: `inv/` = `src/features/invites/`, `gst/` = `src/features/guests/`. Studio della prova: `.adf/state/pagina-inviti/prova-tecnica.md`.

## Punti critici
| Area | Che cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi e infrastruttura | nessuno | le prove usano la quota email esistente (Resend gratuito: 100 al giorno, da `src/lib/email/service.ts` e ADR-0010) | – |
| Dipendenze | nessuna | – | – |
| Dati e migrazioni | nessuna. Uniche scritture: un posto nel contatore delle prove (`email_service_test_take`, già in produzione) e, se il servizio rifiuta l'accesso, il segno di guasto che c'è già | il conto è condiviso con "Servizio email" | sì |
| Sicurezza e dati personali | link pubblico `/rsvp/prova/{biglietto}` con nomi, data e luogo **cifrati**, valido 72 ore; route che manda a un indirizzo scritto a mano | il singolo link non si revoca; chi lo ha lo apre. Freni: sessione, `guests/write`, un indirizzo, 5 in 10 minuti e 20 in 24 ore | si spengono tutti insieme cambiando versione dell'etichetta |
| Resto del sistema | la vista dell'invitato si estrae dalla pagina vera; stato della linguetta spostato in `GuestsScreen`; pezzi condivisi con il save the date | protetti dai test pubblici e del save the date | sì |
| Operazioni irreversibili | solo l'email partita | – | no |

## Scostamenti dal design
1. **Limiti dell'email.** Il contatore risponde solo sì o no (no anche per un errore del database): non si può dire "fra {n} minuti" né quale limite è scattato senza una migrazione. Testo unico: "Per ora le prove per email sono finite (5 in 10 minuti, 20 al giorno). Riprovate fra 10 minuti o domani. In chat potete provare subito."
2. **Avviso in chiusura.** `couple/use-leave-guard.ts` blocca anche "Indietro" e tiene acceso lo schermo: è fatto per gli invii. Per le bozze basta un avviso `beforeunload` in un hook nuovo.
3. **"Mandare le email?"** dice "prova con un invitato finto" (`EmailAllDialog.tsx:40`): diventa "Prima del primo invio a tutti, usate Manda una prova." È l'unica modifica a quel flusso.
4. **"Manda gli inviti" quando restano solo inviti da rimandare:** resta visibile. La voce email, senza nessuno in attesa ma con qualcuno che l'ha già ricevuta, dice "Nessuno in attesa: potete includere chi l'ha già ricevuto."
5. **Save the date superato** si legge due volte (avviso e riquadro), come chiede il design: due `data-testid` diversi (`inv-std-changed`, `std-entry-changed`).
6. **Un testo dei fogli d'invio cambia:** "…toglilo nella scheda Inviti, sotto Aspetto…" (`inv/couple/send-invite.ts:223`) diventa "sotto Cosa c'è scritto", perché la frase si sposta lì.

## Stato attuale
- `inv/couple/InvitesTab.tsx` (409 righe) tiene tutto: evento, bozze, "Per chi", salvataggi, tre sezioni. È dentro un `TabsContent` di Radix (`gst/GuestsScreen.tsx:1172-1201`): cambiando linguetta si smonta e perde le bozze.
- Le azioni di salvataggio non rileggono la pagina (`inv/actions.ts`, nessun `revalidatePath`) e `useInvitesSave` parte dai dati ricevuti (`useState(initial)`): dalla lettura, tornando sulla linguetta ricompaiono i valori e le versioni di prima. T2 lo dimostra con un test e lo risolve.
- `useInvitesSave.failed` è uno solo e non dice quale scheda; i salvataggi vanno in fila, ogni testo con la sua versione.
- `EventSwitch`, `StylePicker`, `PhraseField`, `InvitePreview` servono anche a `inv/save-the-date/SaveTheDateSheet.tsx`; `InvitePreview` anche a `rsvp/SendPanel.tsx` e `SentInvites.tsx`; `previewOptions` e `inviteCounts` anche a Home (`src/features/home/box-data.ts`).
- "Manda a tutti" viene da `gst/use-guest-emails.ts` (`toAll`), la coda dalla voce "Invia i link" (`GuestsScreen.tsx:648-655`, spenta con i link scaduti).
- L'email vera passa da `inv/email/compose.ts` (dati dal database, link vero), `email/send.ts` e `POST /api/inviti/email`.

## Soluzione
1. **Stato sopra la linguetta.** `useInvitesDraft` vive in `GuestsScreen`: evento, canale, "Per chi", colori ricordati, bozze e salvataggi (`useInvitesSave`). Le bozze sono solo le **differenze**: assente = testo salvato o predefinito. Dati riletti dal server entrano se nulla è in corso di salvataggio e non hanno versioni più vecchie.
2. **Pagina a pezzi.** T2 divide `InvitesTab` in cinque componenti senza cambiare l'aspetto; poi T5 e T7 li ridisegnano su file separati. Dove un pezzo condiviso cambia aspetto si aggiunge una prop facoltativa: senza, resta com'è.
3. **Prova.** Il server compone dallo schermo e non scrive; restituisce contenuto, messaggi, link cifrato e biglietto per l'email. Il browser disegna video e GIF da quella risposta. Pagina pubblica dal solo biglietto, senza database. Email da una route separata, che prende il posto dal contatore per ultimo.
4. **Messaggi finiti nel pannello:** composti nel browser con `renderTemplate`, già usato oggi, senza chiamate a ogni tasto. L'email esatta si vede nel foglio.

### Contratto condiviso
T1 scrive `inv/test/contract.ts` (solo tipi e costanti, nessun import dal server) e un `TestInviteSheet` vuoto; T2 scrive `InvitesDraft`. Chi viene dopo non cambia queste firme senza passare dall'architetto.

```ts
// inv/test/contract.ts
export type TestScreen = Readonly<{
  event: InviteEvent; style: StyleId; palette: PaletteNumber;
  time: string | null; first: 1 | 2;
  texts: Readonly<Record<EditableText, string | null>>; // null = predefinito
  guestIds: readonly string[] | null;                   // null = nomi di esempio
}>;
export type TestBlocked = Readonly<{ why: "no_date" } | { why: "text"; field: EditableText; message: string }>;
type Ready<T> = ({ ok: true } & T) | { ok: false; blocked: TestBlocked };
export type PreparedTest = Readonly<{
  content: InviteContent; url: string; expiresAt: string; ownEmail: string | null;
  chat: Ready<{ text: string; words: string }>;         // words = senza il link, per Telegram
  email: Ready<{ ticket: string; from: string; subject: string; html: string }>;
}>;
export type PrepareTestResult = { ok: true; test: PreparedTest }
  | { ok: false; why: "session" | "forbidden" | "no_couple" | "too_many_names" | "changed" | "unavailable" };
// inv/test/actions.ts ("use server")
export function prepareTestAction(screen: TestScreen): Promise<PrepareTestResult>;
// POST /api/inviti/prova, multipart { ticket, to, gif }
export type TestEmailReply = { kind: "sent" } | { kind: "uncertain" }
  | { kind: "refused"; why: "session" | "forbidden" | "address" | "limit" | "off" | "expired" | "bad_request" | "too_big" | "rejected" | "unavailable" };

// props di inv/couple/TestInviteSheet.tsx
export type TestInviteSheetProps = Readonly<{
  start: { event: InviteEvent; optionId: string };      // "sample" = esempio
  optionsOf: (event: InviteEvent) => readonly PreviewOption[];
  screenOf: (event: InviteEvent, optionId: string) => TestScreen;
  unsaved: (event: InviteEvent) => boolean;
  service: EmailService | null;                         // null = email non disponibili
  onOpenChange: (open: boolean) => void;
}>;

// inv/couple/summary.ts: PreviewOption guadagna `guestIds: readonly string[]`
// inv/couple/use-invites-draft.ts
export type DraftKey = `${InviteEvent}.${EditableText}`;
export type InvitesDraft = Readonly<{
  event: InviteEvent; setEvent(e: InviteEvent): void;
  channel: "chat" | "email"; setChannel(c: "chat" | "email"): void;
  chosen: string; setChosen(id: string): void;
  drafts: Readonly<Partial<Record<DraftKey, string>>>;
  setDraft(key: DraftKey, value: string | undefined): void;
  dirty: ReadonlySet<DraftKey>;
  remembered: Readonly<Partial<Record<StyleId, PaletteNumber>>>;
  save: ReturnType<typeof useInvitesSave>;              // Failed guadagna `target: "look" | "time" | "first" | DraftKey`
}>;
export function useInvitesDraft(data: InvitesData | null, coupleCount: number): InvitesDraft | null;
// InvitesTab: nuove props `draft: InvitesDraft` e `queue: { onOpen(): void } | "expired" | null`;
// TabEmail.toAll guadagna `others: number` (chi ha già un invito e si può includere)
```

## Alternative scartate
| Opzione | A favore | Perché no |
|---|---|---|
| Tenere montata la linguetta nascosta (`forceMount`) | nessuno stato da spostare | animazione e canvas vivi dietro Persone; dati fermi alla prima apertura |
| Bozze in `localStorage`, come nel save the date | resistono alla ricarica | una bozza vecchia ricompare giorni dopo su un altro testo salvato; il design chiede l'avviso del browser |
| Tabella per le prove, invitato nascosto, link vero in modo prova | link corto, revoca | `prova-tecnica.md` §3 |

## Rischi
| Rischio | Prob. | Impatto | Contromisura |
|---|---|---|---|
| La pagina vera degli invitati cambia con l'estrazione | bassa | alto | T3 sposta senza riscrivere; `rsvp.golden` e gli e2e pubblici passano **senza toccare le attese** |
| Il foglio del save the date cambia aspetto | media | medio | solo prop facoltative; `SaveTheDateSheet.test.tsx` ed e2e invariati nel foglio |
| Test che passano a vuoto: "Manda a tutti" assente è vero anche se il menu è rotto | alta | medio | T8 sostituisce ogni `toHaveCount(0)` su quel nome con la presenza di "Manda in chat" |
| Doppia versione dopo lo spostamento dello stato (conflitti falsi) | media | alto | test di T2: salva, cambia linguetta, torna, salva ancora; due partner |
| Link lungo tagliato da una chat | bassa | medio | misura in T1 (limite 1200 byte di dati), prova a mano su telefoni veri |

## Passi
| Passo | Attività | Che cosa si può vedere |
|---|---|---|
| S1 Fondamenta | T1, T2 insieme | la pagina è uguale a prima, ma bozze e "Per chi" restano passando da Persone |
| S2 Pagina e motore | T3, T4, T5 insieme | pagina nuova (senza menu); un link di prova si apre sul telefono |
| S3 Foglio e menu | T6, T7 insieme | prova in ogni canale e "Manda gli inviti", percorso completo |
| S4 Verifica e documenti | T8, T9 insieme | controlli visivi, Guida aggiornata |

## Attività
File di una stessa riga di passo mai in comune. Dove un file torna in un passo dopo, è scritto.

| # | Attività | Ruolo | File | Dipende da | AC |
|---|---|---|---|---|---|
| T1 | Contratto, biglietto (AES-256-GCM, HKDF da `RSVP_LINK_SECRET`, etichetta `r2y-invite-test:v1`, tipi `page` 72 h e `mail` 30 min legato all'utente), preparazione; estrae da `compose.ts` la parte pura | backend | nuovi `inv/test/{contract,ticket,prepare,actions}.ts` con test, `inv/couple/TestInviteSheet.tsx` vuoto; `inv/email/compose.ts`, `inv/email/send.test.ts` | – | 11, 13, 16 |
| T2 | Stato sopra la linguetta; divide `InvitesTab` a parità di aspetto; `queue`, `others`, `guestIds`, `target`; scheletro in un file suo; avviso `beforeunload` | frontend | nuovi `inv/couple/use-invites-draft.ts`, `inv/couple/{SummaryCard,LookCard,WordsCard,MessagesCard,PreviewColumn,InvitesSkeleton}.tsx`, `src/lib/hooks/use-unsaved-warning.ts`, con test; `inv/couple/{InvitesTab,Blocks}.tsx`, `useInvitesSave.ts`, `summary.ts`, `copy.ts`, `InvitesTab.test.tsx`, `summary.test.ts`; `gst/{GuestsScreen.tsx,use-guest-emails.ts,invites-tab.test.tsx,invite-wiring.test.tsx,invite-marks.test.tsx}` | – | 7, 8 |
| T3 | Pagina di prova: vista estratta, fascia, risposta finta (non importa Supabase né `public-rpc`), scaduta, alterata; tema dal biglietto nel proxy | frontend | nuovi `src/app/(public)/rsvp/prova/[ticket]/page.tsx`, `inv/test/answer-action.ts`, `src/features/rsvp/public/GuestPageView.tsx`, con test; `src/app/(public)/rsvp/[token]/page.tsx`, `src/proxy.ts`, `src/proxy.test.ts` | T1 | 13, 14 |
| T4 | Email di prova: route, lettura limitata riusabile, contatore esposto da `lib/email` (l'elenco di `email-service-scope.test.ts` non cambia) | backend | nuovi `src/app/api/inviti/prova/route.ts`, `inv/test/send.ts`, con test; `inv/email/request.ts`, `request.test.ts`, `src/lib/email/{service,index}.ts` | T1 | 12, 13, 15 |
| T5 | Aspetto nuovo: griglia, titoli Matrimonio e Party, Aspetto, Cosa c'è scritto (una sola ora), Messaggi finiti, colonna dell'anteprima con "Manda una prova", errori nella scheda, stati, scheletro | frontend | nuovi `inv/couple/{EventTitles,FinishedMessage}.tsx`; `inv/couple/{InvitesTab,LookCard,WordsCard,MessagesCard,PreviewColumn,InvitesSkeleton,Blocks,StylePicker,PhraseField,InvitePreview}.tsx`, `copy.ts`, `InvitesTab.test.tsx`, `InvitePreview.test.tsx`; `gst/invite-marks.test.tsx` (pulsante "Messaggi") | T1, T2 | 1, 2, 5, 6, 7, 8, 9, 10, 16, 17 |
| T6 | Foglio della prova: preparazione, cinque canali, esiti, testi del §4; collegamento Telegram; `VideoBusy` nel foglio | frontend | `inv/couple/TestInviteSheet.tsx`; nuovi `inv/couple/use-test-invite.ts`, `inv/test/{client,copy}.ts`, con test; `src/features/rsvp/view.ts`, `view.test.ts` | T1, T4 | 9, 11, 12, 15, 16, 17 |
| T7 | Riepilogo nuovo, menu "Manda gli inviti", avvisi, riquadro del save the date in fondo, frase di "Mandare le email?" | frontend | nuovi `inv/couple/SendMenu.tsx`, test; `inv/couple/{SummaryCard,InvitesTab,EmailAllDialog,EmailOffer}.tsx`, `send-invite.ts`, `email-ui.test.tsx`, `InvitesTab.test.tsx`, `inv/save-the-date/{SaveTheDateBlock.tsx,SaveTheDateSheet.test.tsx}`, `gst/{GuestsScreen.tsx,invite-marks.test.tsx}` (dopo T2 e T5) | T5 | 1, 3, 4, 17 |
| T8 | e2e e controlli visivi (elenco sotto) | qa | `e2e/**` | T3, T6, T7 | tutti |
| T9 | Guida, documenti, ADR | technical writer | `docs/**` | T6, T7 | – |

Note per chi sviluppa:
- **T2:** `inviteCounts` e `previewOptions` restano compatibili con Home. `SummaryBlock` e la frase `trial` passano in `SummaryCard.tsx`.
- **T5:** "Per chi" non più adatto all'evento non cambia `chosen`. La prova riceve i testi di `draft`, un testo non valido compreso (lo rifiuta il server con il motivo). Durante la prova la pagina avvolge l'anteprima in `VideoBusy`.
- **T7:** `invite-counts` resta la frase di oggi per intero, visibile solo ai lettori di schermo; i numeri grandi sono `aria-hidden`; "da rimandare" è un pulsante che contiene nel nome il testo visibile ("2 da rimandare, vedi chi sono"). I dati del save the date (`useSaveTheDateData`, `useSaveTheDateSend`) salgono in `InvitesTab`: un `useSaveTheDateEntry` unico alimenta avviso e riquadro; l'errore del segno resta nel riquadro.
- **T7, regola del pulsante:** c'è se si può scrivere e (da mandare + da rimandare + email in attesa) > 0. Link scaduti: avviso "I link sono scaduti: sposta la data per riattivarli." e niente pulsante.

## Piano di test
| Livello | Che cosa e casi | AC | Chi |
|---|---|---|---|
| Unit | biglietto: scaduto, alterato, tipo scambiato, altro utente, troppo lungo, nessun nome in chiaro | 14, 15 | T1 |
| Unit | composizione vera e di prova uguali salvo le differenze volute: due eventi, un nome, molti nomi, testi non salvati, dato mancante | 11, 16 | T1 |
| Unit | bozze e salvataggi: cambio evento, canale, linguetta e ritorno; salva due volte senza conflitto falso; dati riletti; `target` dell'errore; "Annulla" | 5, 7, 8, 10 | T2 |
| Unit | risposta finta: elenco degli import; pagina di prova: fascia, scaduta, 404, titolo senza nomi, niente lista nozze; proxy: tema, biglietto alterato | 13, 14 | T3 |
| Unit | route: senza sessione, sola lettura, altra origine, due indirizzi, a capo, GIF falsa, limite, contatore muto (non parte nulla), email spente, esito incerto | 12, 15 | T4 |
| Integrazione (database locale) | impronta di invitati, gruppi, link, risposte, inviti mandati, posti e testi identica prima e dopo una prova; sesta prova rifiutata | 13, 15 | T4 |
| Unit | pagina: ordine, sola lettura, dati mancanti, Inserisci, Salva e predefinito solo quando servono, punti, conflitto, errore nella scheda | 1, 5, 6, 8, 10, 16 | T5 |
| Unit | foglio: ogni riga di `design.md` §4; niente chiamate di segno; Telegram e WhatsApp | 9, 11, 12, 15, 16 | T6 |
| Unit | menu: email accese, spente, senza indirizzi, interrotte, nessuno, scaduti, solo da rimandare | 3, 4 | T7 |
| e2e nuovo `inviti.prova.mobile.spec.ts` | email con Mailpit; condivisione finta di `support/chat.ts`; Copia, WhatsApp, Telegram; apro il link da ospite, rispondo, ricarico e il modulo è vuoto; impronta delle righe identica; senza JavaScript la fascia si legge | 11-14 | T8 |
| Visivi (una volta, alla fine) | elenco di `design.md` §8, con axe | 2, 9, 17 | T8 |
| A mano (utente, telefoni veri) | WhatsApp e Telegram: link lungo intero e toccabile; Gmail | 12, 14 | utente |

**e2e da aggiornare (T8):**
- `support/email.ts` (`openAll`, riga 453: passa dal menu), `inviti.email.mobile` (343, 392, 484, 496, 791, 809, 837-840), `email-off` (176-179), `email-app` (790, 800, 980): voci del menu, "Manda in chat", "Modifica il messaggio".
- `inviti.couple.mobile`: 128-151 (sezioni, frase dell'invitato finto, "Salva" ora assente), 300-305 (un'ora per evento), 335-430, 442-455, 477-489, 913.
- `inviti.chat.mobile`: 453 (scostamento 6) e 833 (nome del pulsante "da rimandare").
- `inviti.old-schema-3`: 33 e 56. `save-the-date`: solo 386 (conta le citazioni nel pannello). `nuova-grafica` 751-759, `a11y`, `cross-browser`: solo se falliscono per nomi cambiati.

**Prove che i flussi non toccati restano uguali:** foglio "Manda l'invito" `inviti.chat.mobile`; coda `rsvp.couple`, `inviti.chat.mobile`; email a tutti `inviti.email.mobile`, `email-app`; save the date `save-the-date`; pagina vera `inviti.public.mobile`, `rsvp.public`, `tests/acceptance/rsvp.golden.test.ts`, `rsvp.invitation-page.test.ts`; schemi vecchi `inviti.old-schema`, `-2`, `-3`.

## Documentazione
| Tipo | Destinazione | Che cosa |
|---|---|---|
| Funzionale | `docs/functional/inviti.md`, `README.md`, `invitati.md` (riga 142) | pagina nuova, menu, "Manda una prova" al posto di "Provare con un invitato finto" |
| Tecnica | `docs/technical/{sicurezza,email-e-job,architettura,ambienti-e-rilascio,sviluppo-locale-e-test}.md` | biglietto, route, contatore condiviso, stato sopra la linguetta, controlli dopo il rilascio (633, 654: prova al posto dell'invitato finto) |
| ADR | `docs/adr/0015-prova-dell-invito-con-biglietto-cifrato.md`; nota in ADR-0003 | sì: secondo tipo di link pubblico, senza revoca |

## Rilascio
- PR con etichetta `e2e-full` → merge su `main`, che **va in produzione**: solo dopo il sì esplicito dell'utente per quella PR.
- Nessuna migrazione, variabile o interruttore; un solo rilascio alla fine di S4.
- **Ritorno indietro:** rilascio precedente su Vercel. I link di prova smettono di aprirsi; nessun dato da sistemare.
- **Dopo il rilascio,** senza scrivere dati: aprire Inviti da computer e telefono, le due linguette, "A tutto schermo". La prima prova per email o in chat la fa l'utente, verso di sé.

## Decisioni
| # | Decisione | Chi | Data |
|---|---|---|---|
| 1 | Design e proposte tecniche approvati | utente (`log.md`) | 2026-12-24 |
| 2 | Scostamenti 1-6 | architetto, confermati dal coordinatore | 2026-12-24 |

## Registro delle modifiche
