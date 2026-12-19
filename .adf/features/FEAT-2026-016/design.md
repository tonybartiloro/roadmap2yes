# FEAT-2026-016 — Design (BOZZA F1: solo flussi e stati)

Riferimenti: `brief.md`; R-04 `.adf/features/FEAT-2026-004/design.md`; R-05 `.adf/features/FEAT-2026-009/design.md`; obiezioni in `reviews/f1-designer.md` (DES-n). Mobile-first 320/360 px, testo 18 px sulla pagina pubblica (`RsvpShell`), 12 temi, shadcn/ui. Da completare in F2: componenti con percorsi, copy finale, wireframe, controlli visivi.

## Pagina degli invitati

Ordine: banner di chiusura (solo pagina chiusa; con `refused` resta il primo) → intestazione → link "Vai alla lista nozze" (solo se lista visibile) → form RSVP o riepilogo → **Lista nozze** → footer.

Sezione `<section aria-labelledby>` con:
1. `<h2>` Lista nozze, frase privacy (le scelte le vedono solo {A} e {B}), "Hai scelto N regali su 5" (se N>0).
2. Regione `role="status"` sempre montata (esiti) e `role="alert"` per errori / rate limit.
3. `<ul>` voci. Ordine fissato al caricamento: le tue, disponibili e Quote, poi `<details>` "Già presi (N)".
4. Ogni voce: `<li id tabIndex=-1>`, `<h3>` nome, riga "Regalo · circa € 120" / "Quota", stato (icona + testo), link "Vedi su {host}", un `<form>` con un solo bottone.

Senza JS: form per voce, POST, 303 a `#voce-…` con `?e=` codice esito, riga status resa dal server, `:target` con anello. Con JS: server action, niente ricarica, focus sulla voce. La sezione sta fuori dal form RSVP.

## Stati della voce per l'invitato

| Voce | Stato | Testo | Comando |
|---|---|---|---|
| Regalo | disponibile | Disponibile | Lo regalo io: {nome} |
| Regalo | mio | Lo regali tu | Non lo regalo più: {nome} |
| Regalo | preso (altri / promesso / ricevuto, indistinguibili) | Già preso | nessuno |
| Regalo | limite 5 | Disponibile + "Puoi prenotare al massimo 5 regali" | aria-disabled col motivo |
| Quota | non partecipo | Quota | Partecipo alla quota: {nome} + aiuto "mettiti d'accordo con {A} e {B}" |
| Quota | partecipo | Partecipi | Non partecipo più: {nome} |
| tutte | richiesta in corso | invariato | aria-disabled (non disabled) |

Esiti (status): "Fatto: lo regali tu" · "Fatto: è di nuovo disponibile" · "Fatto: partecipi" · "Fatto: non partecipi più".
Errori (alert, sezione ricaricata, focus sulla voce): "Qualcun altro l'ha appena scelto: guarda gli altri regali" · "Questa voce non c'è più" · "La lista non è più visibile" · "Troppi tentativi: riprova tra 15 minuti" · "Lo regali già tu" · limite 5. Annullare ciò che è già annullato = successo.
Link non funzionante → pagina neutra di R-04. Lista spenta o senza voci → sezione assente. Tutto preso → "Tutto già preso. Grazie!".

## Flusso dell'invitato

1. Apre il link, risponde (o vede il riepilogo), segue "Vai alla lista nozze" o scorre.
2. Tocca "Lo regalo io: X" senza conferma → voce "Lo regali tu", conteggio aggiornato, status annunciato, focus sulla voce.
3. Cambia idea: "Non lo regalo più: X" (sempre visibile, è l'annullo).
4. Altri link vedono "Già preso" al prossimo caricamento (pagina aperta = stato vecchio; l'azione dà esito corretto).

## Lato coppia (`/regali`)

- Interruttore "Mostra la lista agli invitati" in cima: `role="switch"`, stato in testo, riga "Le prenotazioni restano salvate"; accensione con conferma (N voci visibili; note, ricevuti, raccolto restano privati); spegnimento immediato + Annulla; anteprima "Vedi come la vede un invitato" (da confermare, QD-C); sola lettura = solo testo.
- Stato in `ItemRow`: Ricevuto (CheckCircle2) → Prenotato da {nome} (BookmarkCheck, testo non troncato) → Promesso (Hourglass) → Da regalare. Quota: "Partecipano: N" con disclosure come "Contributi".
- "Togli prenotazione" in "Altre azioni": dialog di conferma che nomina il gruppo e dice che non riceve avvisi (QD-B), poi toast Annulla ≥ 8 s. "Togli partecipazione: {nome} · {voce}" senza dialog. "Segna promesso" assente sul prenotato.
- Elimina voce prenotata: conferma con nome destinatario (AC10). "Prenotato da {nome} · non più tra i link attivi" in testo secondario (AC11).
- Perdita in gara (AC6): "L'ha appena prenotato {destinatario}" via toast; focus sulla voce.

## Accessibilità (sintesi)

Bersagli ≥ 44 px, etichette col nome della voce, stati sempre in testo+icona, `<details>` nativo, `break-words` su nomi, nessun toast sulla pagina pubblica, link esterni `target=_blank rel="noopener noreferrer"` con testo "(si apre in una nuova scheda)".
