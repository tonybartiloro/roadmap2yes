# FEAT-2026-029 — Verifica visiva, giro 1 (uscita 1)

Fonte: le schermate di `ng-t6/` (build di T6, dati finti), guardate in fogli a scala ridotta; nessuna prova sull'app in esecuzione. Non ripetuti QA-1, QA-2, QA-3.

**Verdetto: nessun bloccante; da correggere DES-1..DES-5.** Menu, logo, testate, temi e scuro sono coerenti con il disegno.

| ID | Severità | Schermata | Problema | Correzione | Closed |
|---|---|---|---|---|---|
| DES-1 | should-fix | `data-e-location-320x700-giardino-dark` | Nella riga della data il "?" va a capo da solo: titolo stretto in quattro righe accanto all'etichetta "Aperta" | Sotto 360 px l'etichetta va sotto il titolo (riga con `flex-wrap`, titolo con base minima di circa 12rem) | ✅ 0b35838 |
| DES-2 | should-fix | `home-1280x800-*` (piena, definitiva, periodo, provvisoria) | In "I vostri inviti" la cartolina è tagliata a metà del nome degli sposi: sembra un errore di caricamento (il bozzetto la mostra intera) | Cartolina scalata per stare intera, o ritaglio che finisce prima del nome con dissolvenza; meglio intera | ✅ cartolina scalata, nomi interi |
| DES-3 | should-fix | `home-periodo-390x844`, `-320x700`, `-1280x800` | Due volte "Scegli la data" (testata e "Da fare adesso"), contro il §6; il titolo "Siete nel periodo che avevate in mente" occupa quattro righe e spinge in basso il resto | La scheda passa al passo successivo, come senza data. Titolo: "È il periodo che volevate" in `text-section` sotto 768 | ✅ un solo "Scegli la data"; titolo invariato, piu piccolo |
| DES-4 | should-fix | `home-definitiva-390x844`, `home-piena-*` (`Rings.tsx:93`) | Con zero fatte l'anello mostra l'icona e sotto solo "su 1" ("Attività su 1"): frase monca. Lo stesso vale per "Risposte" senza risposte ("su N") | Con zero: unità "da iniziare" per Attività e "N in attesa" per Risposte; l'etichetta letta resta | ✅ "0 su N"; senza risposte anello vuoto |
| DES-5 | should-fix | `aspetto-390x844`, `aspetto-320x700` | Chiaro / scuro: tre pulsanti che vanno a capo, "Scuro" resta solo sulla seconda riga | Griglia di tre colonne uguali con etichetta a capo dentro il pulsante, o linguette del nuovo stile | ✅ 0b35838 |
| DES-6 | nit | `home-oggi-1280x800`, `home-dopo-1280x800` | A destra una scheda bassa accanto alla testata alta; in "dopo" è una riga sola in cima: pagina sbilanciata | La scheda di destra prende l'altezza della testata, contenuto centrato | ✅ le schede a destra prendono l'altezza della testata |
| DES-7 | nit | `home-*` con "Poi:" | "Poi: Confermare…, Contattare…": maiuscole dopo i due punti e la virgola (il bozzetto ha minuscole) | Iniziale minuscola nei titoli dopo "Poi:", lasciando i nomi propri | ✅ "Poi" come etichetta, titoli invariati separati da · |
| DES-8 | nit | `altro-390x844-*`, `altro-844x390` | La scheda "Regali" ha la seconda riga vuota accanto a "Data e location" che ne ha una | Sempre una riga: "Nessuno da ringraziare" o "N voci in lista" | ✅ 0b35838 |
| DES-9 | nit | `regali-390x844`, `regali-320x700-giardino-dark` | Linguette "Lista / Ricevuti" miste: fondo nuovo con la sottolineatura vecchia (le altre pagine hanno la pastiglia) | Usare lo stile unico di `ui/tabs` ora, o confermare che resta fino all'uscita 3 | ✅ 0b35838 |

## Non verificato
- Home a 320 (solo il periodo), 768, 844×390, 1024, 1920: non ci sono schermate, benché `plan.md` chieda lo stato normale alle 7 misure.
- Home con nomi lunghi, 1.254 giorni, data passata, email spente, stima oltre budget, partner assente, sola lettura, caricamento, errore.
- Scheda "Inviti": le schermate `inviti-*` mostrano "Persone".
- Fogli, dialoghi, toast, focus, hover, movimento, contrasto misurato; testo delle pagine lunghe della guida.
