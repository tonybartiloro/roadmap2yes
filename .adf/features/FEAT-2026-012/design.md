# FEAT-2026-012 — design (F2, finale)

Brief: `brief.md` (AC1-AC18, D1-D6). Qui: flussi, stati, componenti, testi, accessibilità, controlli visivi. Nomi finti (Marco Rossi). Lingua: italiano, "tu". Il termine "party" resta così (roadmap).

## Parte 1 — invitati

### Flussi
1. **Persona** (`GuestSheet`): sotto il lato, "Viene a" a due segmenti, "Tutto" (predefinito) e "Solo al party"; aiuto "Chi viene solo al party non ha posto a tavola." Con "Solo al party" il campo "Tavolo" sparisce e al suo posto c'è lo stesso aiuto (DES-19). Su una persona seduta: prima del salvataggio, conferma "Marco Rossi lascia il tavolo «Tavolo 3»." con "Segna comunque" / "Annulla". "Salva e aggiungi un altro" conserva la scelta. Nel modulo, l'Annulla del toast compare solo su "Segnato solo al party." e "Ora viene a tutto.". Sposo: nessun campo. Sola lettura: riga di testo "Viene a: solo al party". Conflitto: il campo compare come gli altri (valori in testo).
2. **Nuovo gruppo** (`FamilySheet`): in cima "Viene a" per tutte le righe (stessa regola del lato); per riga interruttore "Solo al party" con etichetta visibile (`ui/switch`); gruppo misto ammesso. Titolo del gruppo "Famiglia Rossi · 3 solo al party" (invariabile).
3. **Massa** (`SelectionBar`): "Assegna…" ha la terza voce "Viene a" (accanto a "Assegna a gruppo" e, con tavoli, "Assegna a tavolo"); apre un foglio come "Assegna a gruppo": due scelte (radio), riga di esito calcolata prima ("12 cambiano, 3 hanno già questo valore, 2 sposi saltati"), bottone "Segna". Nessuno cambia: bottone disabilitato + "Nessuno cambia.". Se qualcuno è seduto, nello stesso foglio: "Lasciano il tavolo: Marco Rossi, Anna Bianchi, Luca Verdi, Sara Neri, Paolo Gialli e altri 12." (max 5 nomi). Dopo: toast "12 persone ora vengono solo al party" + "Annulla" per ≥ 8 s; l'Annulla rimette segno, tavolo e posto; se un posto è occupato: "Ho rimesso 3 persone; 1 posto era già occupato."
4. **Lista**: `GuestRow` ha il segno "Solo al party" in testo sulla seconda riga (va a capo a 320 px; ordine nome → segno → risposta). Riepilogo "42 persone, di cui 10 solo al party" (solo se > 0). `FiltersSheet`: "Viene a: Tutti / Tutto / Solo al party", combinabile; chip "Viene a: solo al party"; "12 di 42".
5. **Presenze** (`PresenceCard`): "Sì 30, di cui 8 solo al party" e riga "Posti a tavola 22"; dettaglio adulti/bambini/neonati su tutti i Sì; con 0 al party la scheda è come oggi. Diete: "Vegetariano 5 (2 al party)" solo se > 0; accanto ai nomi, il segno "solo al party".
6. **Sala**: i solo al party non compaiono in "Aggiungi persone", "Assegna a tavolo", "Fai sedere i testimoni qui" né in "Senza tavolo", sotto la quale, e in lista con il filtro "Senza tavolo": "2 persone solo al party non hanno tavolo." "Aggiungi un gruppo intero": gruppo tutto al party = voce disabilitata "Sono tutti solo al party."; misto = "Aggiunte 3 persone; 2 solo al party non hanno posto."
7. **Pagina pubblica** (`RsvpPersonCard`): per chi è al party: "Invito: solo al party", "Ti aspettano al party.", "Ora e luogo te li dicono gli sposi." Le altre persone del link: "Invito: tutto". Senza persone al party la pagina è identica a oggi. Data e luogo in testa restano. Senza JavaScript, 18 px.
8. **CSV**: colonna `invito` (`tutto`/`party`) dopo `note`; errore "Riga 5: «invito» deve essere «tutto» o «party»" (gli errori di riga non hanno il punto finale). Sotto schema vecchio: "Riga 5: il segno «party» non è disponibile ora"
9. **Esportazione JSON**: solo dati, nessuna schermata.

### Stati
| Schermata | Caricamento | Vuoto | Errore | Successo | Sola lettura |
|---|---|---|---|---|---|
| Foglio "Viene a" (massa) | "Un attimo…" sul bottone | "Nessuno cambia." | "Non sono riuscito a cambiare. Riprova." | toast + Annulla | voce assente |
| Conferma "lascia il tavolo" | bottone "Un attimo…" | — | come sopra; "Questa persona non può sedersi: viene solo al party." (codice `party_only_table`) | persona salvata | — |
| Filtro | come oggi | "Nessuno viene solo al party." + "Togli il filtro" | come oggi | chip + "12 di 42" | come oggi |
| Annulla | — | — | "Non sono riuscito ad annullare." | "Rimesse a posto" o frase con posto occupato | — |
| Sala | come oggi | candidati vuoti: "Nessuno da far sedere." (con riga solo al party se > 0) | come oggi | frasi sopra | come oggi |
| Presenze | come oggi | 0 al party = come oggi | come oggi | frasi sopra | come oggi |
| Pagina pubblica | come oggi | senza persone al party = come oggi | come oggi | come oggi | — |
| Schema vecchio | campo, filtro, azione nascosti; resto uguale; scritture: "Questa funzione non è ancora pronta. Riprova tra qualche minuto." | | | | |

Codici DB nuovi: `party_only_table` "Chi viene solo al party non ha posto a tavola."; `party_only_spouse` "Gli sposi vengono sempre a tutto."

## Parte 2 — stime e prezzo party

### Flussi
10. **Numero per le stime** (`GuestCountDialog`, "Per quante persone?"): ogni fonte ha due parti. Opzioni: "La lista invitati" e "Chi ha detto sì" con dettaglio "per 92 persone + 30 solo al party" (con 0 al party "per 92 persone"); "Scrivo io i numeri" apre due `fieldset` con legenda "Tutto" e "Solo al party", ognuno con Adulti, Bambini, Neonati (0-9999, `inputmode="numeric"`). Etichette accessibili "Adulti, solo al party". Aiuto sui party: "Lascia vuoto se non ci sono." Sotto 640 px i campi vanno in colonna. Conferma: "Ora le stime usano 92 persone + 30 solo al party." Errore di numero: "Scrivi un numero da 0 a 9999." come oggi.
11. **Foglio location** (`CostsSection`): "Prezzo party a persona" subito dopo "Prezzo a persona", tre campi (Adulti, Bambini, Neonati) facoltativi, stesse regole; nomi accessibili "Prezzo party, adulti"; aiuto "0 se il party non costa; vuoto se non lo so." Con persone al party > 0 e adulti vuoto, il campo mostra "Manca il prezzo party: senza, il totale è incompleto." Per i costi "A persona" l'aiuto del tipo dice "Conta solo chi viene a tutto." Un solo "Salva".
12. **Avviso doppio conteggio** (`ui/alert`, informativo, per foglio, mai per riga): visibile se persone al party > 0 e c'è almeno un costo "A quantità": "Hai 30 persone solo al party. Se un costo a quantità le conta già, non contarle due volte."
13. **Totale e dettaglio** (`EstimateSummary`, `CostBreakdown`): "Totale stimato per 92 persone + 30 solo al party". Righe "A persona" con "Open bar · 92 persone a tutto: € 1.840"; riga "Party · 30 adulti × € 40 = € 1.200"; "Party · 5 bambini × € 20 = € 100" e "Party · 2 neonati × gratis = € 0" solo se > 0; la somma delle righe è il totale.
14. **Stati del totale**: "Incompleta: manca il prezzo a persona" (Tutto > 0); "Incompleta: manca il prezzo party" (party > 0); con entrambi "Incompleta: mancano il prezzo a persona e il prezzo party"; "Nessuna persona nel numero scelto" solo se entrambe le parti sono 0; "Costi da inserire" e "Numero non disponibile" come oggi.
15. **Confronto** (`CostCompare`, `CompareOptions`): su ogni opzione "Prezzo adulti € 90 · Prezzo party € 40"; totali, ordine e gruppi con le regole sopra. "Confronta 2": riga "Prezzo party" ("Adulti € 40 · Bambini come gli adulti · Neonati gratis"), "—" se manca.
16. **Porta nel Budget** (`BudgetLinkDialog`): propone il totale con la parte party e "per 92 persone + 30 solo al party"; "La stima della location è cambiata" (`EstimateChangedHint`) scatta anche per prezzo party, segni e numeri party; con 0 al party mai.
17. **Conflitto e storico**: nel dialogo di conflitto "Prezzo party a persona" appare come gli altri prezzi (valori in testo); nello storico "Prezzo party a persona" senza importi; il numero per le stime non va nello storico.
18. **Guida**: riga "Da un costo a quantità per il party al prezzo party" (testo del technical-writer).

### Stati
| Schermata | Caricamento | Vuoto | Errore | Successo | Sola lettura |
|---|---|---|---|---|---|
| Numero per le stime | scheletro come oggi | party vuoti = 0 | "Non sono riuscito a salvare. Riprova." | "Ora le stime usano …" | dialogo non si apre; numeri in testo |
| Prezzo party | — | tutto vuoto = "non lo so" | importo fuori limite: stesso messaggio dei prezzi di oggi | "Salvato" | campi in testo |
| Totale | scheletro | "Costi da inserire" | "Numero non disponibile" | totale + dettaglio | come oggi |
| Confronto | come oggi | "—" per party mancante | come oggi | come oggi | come oggi |
| Schema vecchio (party) | prezzo party, numeri party, avviso e righe party nascosti; totale come oggi | | | | |

## Componenti
Riusati: `ui/radio-group`, `ui/switch`, `ui/alert`, `ui/sheet`/`drawer`, `SelectionBar`, `GuestSheet`, `FamilySheet`, `FiltersSheet`, `GuestRow`, `GroupHeader`, `Summary`, `TableAddPeople`, `WitnessesSwitch`, `PresenceCard`, `DietSummary`, `RsvpPersonCard`, `GuestCountDialog`, `CostsSection`, `CostBreakdown`, `CostCompare`, `EstimateSummary`, `BudgetLinkDialog`, `EstimateChangedHint`, `decisions/CompareOptions`, `decisions/OptionFormSheet`, toast con Annulla (`use-guest-actions.ts`). Nuovo: un piccolo `PartyBadge` (testo "Solo al party") condiviso da lista, Presenze e Sala; nessun altro.

## Accessibilità
- Segno, filtro, interruttori, avvisi e stati sempre in testo, mai solo colore o icona.
- Etichette complete: "Adulti, solo al party", "Prezzo party, adulti", "Viene a" come `legend`/`radiogroup`.
- Una sola regione `aria-live="polite"` per esiti di massa, Annulla e Sala; il toast non ripete il testo.
- Tastiera: frecce nei segmenti, Spazio sugli interruttori, fogli e dialoghi con focus intrappolato e ritorno al comando; Esc chiude. Focus mai coperto da barra o toast.
- Bersagli ≥ 44 px, da 320 px; `inputmode="numeric"`; messaggi di errore legati al campo (`aria-describedby`).
- Pagina pubblica: testo statico, senza JavaScript, 18 px, leggibile nel browser di WhatsApp.
- Solo token del tema; axe nei 12 temi (QA finale).

## Responsive
< 640 px: segno a capo sotto il nome, fieldset in colonna, fogli a tutta larghezza (drawer). ≥ 640 px: fieldset affiancati, tre campi prezzo in riga come oggi.

## Wireframe (telefono, foglio "Viene a")
```
Viene a                      [x]
( ) Tutto
(*) Solo al party
12 cambiano, 3 hanno già questo
valore, 2 sposi saltati.
Lasciano il tavolo: Marco Rossi,
Anna Bianchi e altri 4.
[ Segna ]            [ Annulla ]
```

## Controlli visivi (F3)
Su 2 temi (chiaro e scuro) a 320 e 1280 px; axe nei 12 temi è dell'e2e.
- [ ] Segno in riga, titolo del gruppo, Presenze, diete: testo visibile, nessun taglio a 320 px
- [ ] Modulo persona: "Viene a", aiuto, "Tavolo" nascosto con "Solo al party", conferma con nomi
- [ ] Nuovo gruppo: segmento in cima + interruttori per riga
- [ ] Foglio "Viene a": esito prima di "Segna", "Nessuno cambia.", Annulla 8 s e posto occupato
- [ ] Filtro, chip, "12 di 42", "Nessuno viene solo al party."
- [ ] Sala: candidati, gruppo disabilitato/misto, riga "2 persone solo al party non hanno tavolo."
- [ ] Pagina pubblica: gruppo misto, tutto al party, senza party (identica a oggi), senza JavaScript
- [ ] Numero per le stime: due fieldset, nomi accessibili, dettagli delle fonti
- [ ] Foglio location: prezzo party, avviso mancante, avviso doppio conteggio
- [ ] Totale: righe "A persona" con persone, righe party, tre stati "Incompleta"
- [ ] Confronto e Confronta 2 con "Prezzo party"; Porta nel Budget; "stima cambiata"
- [ ] Schema vecchio: nessun campo party, totali come oggi
- [ ] Segna presenza e stampa della Sala senza regressioni (DES-21)
