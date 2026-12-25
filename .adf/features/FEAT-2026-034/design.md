# FEAT-2026-034 — Fornitori e pagamenti: design (bozza F1)

Bozze con dati finti, tema Velluto, fuori dal repo: `scratchpad/f34/` (`telefono.png`, `computer-1…7`, `stati-fornitore.png`). Da far giudicare alla coppia.

## Scelte di fondo
- Due porte in Soldi, nessuna scheda in testata: riga **Fornitori** (quanti, ancora da pagare; forma di `CostsLink`) e **Tutti i pagamenti** in fondo a **Prossimi pagamenti** (sostituisce "N pagamenti da fare…" e, da computer, "Altri N pagamenti", così il totale accanto non si allunga). Ogni pagamento ha prima il nome del fornitore, sotto tipo e data. La riga appare anche con zero fornitori ("Nessuno ancora").
- Riga Fornitori: telefono subito sotto il totale; computer in testa alla colonna sinistra.
- Indirizzi proposti: `/budget/fornitori`, `/budget/fornitori/[id]`, `/budget/pagamenti`; "Indietro: Soldi" / "Indietro: Fornitori".

## Schermate (telefono / computer da 1024 px)
| Schermata | Telefono | Computer |
|---|---|---|
| Fornitori | riepilogo, avviso scaduto, elenco, Voci senza fornitore, Tutti i pagamenti | a sinistra come telefono, con colonne Fornitore · Prossimo pagamento · Concordato · Da pagare; a destra il fornitore scelto (420 px, `SideColumn`) |
| Fornitore | pagina propria | colonna destra; all'apertura: il primo con pagamento scaduto, altrimenti il primo della lista |
| Primo ingresso | frase, location scelta, costi contati, categorie | stesso, con "Cosa tenete qui" a destra (esempio dichiarato) |
| Aggiungi | `Sheet` dal basso, piede fisso | stesso, centrato, 560 px |
| Pagamenti | riepilogo, gruppi, righe su due linee | riepilogo, indice dei gruppi e Fornitori a sinistra; righe data · fornitore · importo · azione a destra |

Ordine fornitore: contatti (subito, icona accanto alla parola), Concordato/Pagato/Da pagare, avviso o prossimo pagamento, Pagamenti, In Soldi, Contatti, Modifica/Elimina. Ordine elenco fornitori: per concordato, dal più alto; "Saldato" in fondo.

## Foglio "Aggiungi un fornitore"
1. **Nome** (unico obbligatorio). 2. **Soldi**: Prezzo concordato + Categoria (obbligatoria se c'è un prezzo); Acconto + Entro il; Già pagato (apre la data del pagamento); Saldo calcolato + Entro il, con "Il giorno del matrimonio" se la data è scelta. 3. **Contatti**: Telefono, Email; "Sito, referente e note" chiuso.
- Prezzo senza acconto: un solo "Saldo" per l'intero. Piede: "Acconto € 600 + saldo € 1.300 = € 1.900" (`aria-live="polite"`).
- Voce già in Soldi con prezzo o pagamenti: blocco Soldi in sola lettura, "Già in Soldi. Qui salvate solo il fornitore: le cifre restano come sono."
- Da location o costo non ancora concordati: la stima è scritta nel prezzo, con sotto "È la stima: scrivete la cifra dell'accordo."

## Stati
| Stato | Cosa si vede |
|---|---|
| Caricamento | `Skeleton` di riepilogo, righe e colonna |
| Errore di lettura | `ErrorState` con "Riprova"; in Soldi la riga Fornitori resta senza cifre; senza tabella non c'è (BR8) |
| Errore di salvataggio | foglio aperto, campi intatti, messaggio nel piede; acconto > prezzo: "L'acconto supera il prezzo concordato." sotto il campo |
| Sola lettura | niente Aggiungi, Segna pagato, matita, Dai un fornitore, Modifica, Elimina; restano Chiama/WhatsApp/Email; primo ingresso: "Nessun fornitore ancora." |
| Scaduto | vino + icona orologio + testo (mai solo colore) |
| Senza data | gruppo "Senza data"; in riga "senza data" |
| Non torna (meno) | "Restano € 500 senza un pagamento" + "Aggiungi il saldo"; in Pagamenti gruppo "Senza un pagamento" |
| Non torna (più) | "Ci sono € 200 in più del concordato. Se il prezzo è cambiato, aggiornatelo in Soldi." + Vedi in Soldi; tono calmo, non blocca |
| Non contati | gruppo chiuso in fondo a Pagamenti; ogni riga dice "voce annullata" o "voce non ancora concordata", senza Segna pagato |
| Senza prezzo | fornitore con soli contatti: "Nessun prezzo ancora" + "Aggiungi il prezzo" |
| Nome lungo | elenco: due righe poi "…" (nome intero in `title` e nella scheda); titoli vanno a capo |
| Dati mancanti | compare solo il contatto che c'è (un solo pulsante è a tutta larghezza) |
| Conflitto / eliminazione | dialogo di conflitto di Soldi (`use-conflict`); conferma "Le voci e i pagamenti restano in Soldi." poi toast con **Annulla** |

## Componenti
Riusati: `PageHeader`, `AddButton`, `SideColumn`, `EmptyState`, `ErrorState`, `Skeleton`, `StackedBar`, `ui/sheet`, `ui/button`, `ui/checkbox`, `DateField`, `MoneyInput`, `Chip`, `ConfirmDialog`, `parts.tsx` (`CARD_BOX`, `AMOUNT`, `Figures`, `euroList`), `categoryIcon`, `usePaymentActions`, `PaymentSheet`.
Nuovi (solo perché non esiste l'equivalente): riga fornitore, pulsanti contatto (link `tel:`, `wa.me`, `mailto:`), riga pagamento condivisa fra le tre schermate, offerta "Aggiungi come fornitore".

## Testi
Titoli: Fornitori, Pagamenti. "Ancora da pagare", "Voci senza fornitore" ("Sono in Soldi ma non sappiamo da chi."), "Dai un fornitore", "Salva il fornitore", "Cominciate da quello che avete già", "Chi altro vi serve?", "Chi vi accompagna quel giorno: quanto avete concordato, quando pagare e a che numero chiamare."

## Accessibilità e adattamento
- Ordine del focus = ordine visivo; foglio con focus sul Nome, ritorno al comando che l'ha aperto; dopo "Segna pagato" il focus resta nella lista.
- Riga elenco: un solo link col nome; scelta con `aria-current`; importi in colonna, a destra, `tabular-nums`. Intestazioni di colonna solo da computer, con etichette `sr-only` per riga sul telefono.
- Contatti e matite 44 px con nome ("Chiama Fiori Prova", "Modifica il pagamento Saldo"); sito `rel="noopener noreferrer"`.
- 320 px: contatti e coppie di campi vanno su una colonna. Fra 1024 e 1280 px l'elenco toglie "Concordato". Chiaro e scuro dai soli token.

## Controlli visivi di accettazione
1. A 390 e 1440 px le bozze corrispondono; logo in cima al menu; nessuno scorrimento orizzontale a 320 px.
2. Importi su una riga, allineati a destra e in colonna anche fra gruppi diversi.
3. Nessuna icona impilata sopra parola e numero (salvo la barra di navigazione esistente).
4. Da Soldi a Fornitori e a Pagamenti: un tocco.
5. Con solo il nome si salva; il saldo segue mentre si scrive.
6. "Da pagare" di Pagamenti = somma dei gruppi = Soldi.
7. Ogni stato della tabella, in chiaro e scuro, axe pulito.

## Obiezioni
- **DES-1** (media, AC5): la stima precompilata come "concordato" può far registrare un accordo mai preso: avviso sotto il campo, o campo vuoto.
- **DES-2** (media, AC7): "Dai un fornitore" deve permettere di scegliere un fornitore esistente, non solo crearne uno.
- **DES-3** (bassa): le categorie in "Chi altro vi serve?" sono un'aggiunta rispetto al brief.
- **DES-4** (bassa): Abiti e altre categorie hanno tutte l'icona portafoglio (`categoryIcon`): proposte icone dedicate.
