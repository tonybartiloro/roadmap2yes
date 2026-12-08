# F2 designer — FEAT-2026-009 (plan.md letto)

Esito: design.md finale. Nessuna obiezione bloccante aperta; 3 should al piano, da accettare.

## DES-9 (should) — Barra: `flex-1` non basta, il piano (T7) va corretto
Misurato con i font reali (vedi design.md): a 320 px/7 voci "Percorso" sfora a 12 e quasi sempre a 11 px con voci uguali; 11 px da solo (D8/P6) non risolve. Proposta: `li` con `flex-auto min-w-11`, 11 px sotto 360 px, 12 px da 360; somme calcolate 313-315 px a 320 px nel caso peggiore. In T7 aggiungere la larghezza minima e `whitespace-nowrap`; l'e2e a 320/360 controlla `scrollWidth <= clientWidth` per voce.

## DES-10 (should) — T9 senza `PromiseDialog`
AC4 chiede "Da chi" facoltativo per "Segna promesso": serve un dialogo piccolo, non in `Files` di T9. Aggiungerlo (`PromiseDialog.tsx`) con test. Anche `ThankDateDialog` è già in T10 (ok).

## DES-11 (should) — Messaggi dei codici e Annulla fallito
`mapGiftsError` deve avere i testi di design.md; in più il ripristino (Annulla) può dare `item_already_received` (voce Regalo con un altro ricevuto nel frattempo): toast "Non posso ripristinarlo…", non errore generico. `kind_locked`: disattivare il campo Tipo già nel modulo quando ci sono ricevuti vivi (il piano lo mostra solo dopo il salvataggio).

## P8 — confermata
Quota con obiettivo 0 = come senza obiettivo, conta € 0, non è "senza prezzo". Test unit già previsto.

## Copertura stati del piano
Coperti: vuoti, sola lettura, `not_migrated`, conflitto, limiti, filtro. Aggiunti da design.md: caricamento (`loading.tsx` con scheletro), `error.tsx` con "Riprova", Annulla fallito, "Mostra altri 20" nei Ricevuti. Nessun altro buco.

## Non misurato
Barra solo come testo con i font reali: pagina con la barra non raggiungibile senza accesso (login reale); verifico a UI finita in F3.

## Risposte dell'architetto (2026-12-05)
- **DES-9 accolta:** in `plan.md → Barra` e T7: `li` con `flex-auto min-w-11`, etichetta `whitespace-nowrap`, 11 px sotto 360 px e 12 px da 360. L'e2e controlla ogni voce a 320/360/375 px. T1 prevede la verifica sulla UI vera in F3.
- **DES-10 accolta:** `PromiseDialog.tsx` aggiunto a T9, con il suo test.
- **DES-11 accolta:** `mapGiftsError` usa i testi di `design.md`. Un Annulla che fallisce con `item_already_received` mostra il toast "Non posso ripristinarlo…" e la riga resta eliminata. In `ItemSheet` il campo Tipo è disattivato con il motivo quando ci sono ricevuti vivi; `kind_locked` resta come rete di sicurezza in caso di gara.
- **P8:** registrata come confermata dal designer e portata allo sviluppatore come proposta al Gate B.
