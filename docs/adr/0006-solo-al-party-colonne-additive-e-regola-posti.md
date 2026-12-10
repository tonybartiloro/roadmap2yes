# ADR-0006 — Invitati solo al party: segno per persona con regola del database, prezzi party in colonne separate

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| proposed | 2026-12-10 | architect (proposta); sviluppatore (Gate B) | FEAT-2026-012 (`.adf/features/FEAT-2026-012/plan.md`) | — (estende ADR-0002, ADR-0005) |

## Context
- R-10 porta un secondo modo di essere invitati: **solo al party**. Un ospite solo al party:
  - non ha posto a tavola;
  - non conta nei posti;
  - ha un suo prezzo per persona nella stima di ogni location.
- Le regole sui posti vivono nel database (ADR-0005), che le applica su ogni percorso. Ci passano anche il codice vecchio durante il deploy (`migrate.yml` gira in parallelo a Vercel), gli Annulla e i testimoni.
- I costi della location stanno in colonne di prezzo e in una lista jsonb `cost_items`. Per quella lista serve un handshake (`cost_items_writer`, FEAT-2026-007) perché il codice vecchio la riscrive per intero.

## Decision
1. **`guests.party_only boolean not null default false`.** È strutturale: entra in `audit_log`, ma non nello storico delle decisioni né in "Novità".
2. **La regola "niente tavolo" sta nel database.** Il check `not party_only or (table_id is null and spouse is null)` e il trigger `guests_a_party` danno codici stabili P0001 (`party_only_table`, `party_only_spouse`). Le RPC di massa (`guests_bulk`, `guests_bulk_undo`, `set_seat_witnesses`) **saltano** queste persone invece di fallire, e le contano in chiavi che il codice vecchio ignora. Le azioni singole sono rifiutate.
3. **Segnare e annullare passano per la coppia `guests_bulk` / `guests_bulk_undo`** (op `party_on`, `party_off` e `party`). Il tavolo e il posto si liberano nello stesso UPDATE; l'Annulla li rimette con la logica di BR11 (FEAT-2026-010).
4. **I prezzi party e i numeri party scritti a mano sono colonne separate.** Il codice vecchio scrive solo colonne con nome, quindi non serve un handshake.
5. **Le funzioni che restituiscono conteggi aggiungono chiavi** (`guestListParty`, `yesParty`). Le chiavi esistenti mantengono il significato di oggi.
6. **La pagina pubblica riceve un solo booleano per persona**, generato dentro `rsvp_people_json` a partire da `rsvp_cover`. Il segno di altre persone non esce mai.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Regola solo nella UI | Nessun SQL ridefinito | Codice vecchio, Annulla e testimoni la violano |
| Segno sul gruppo | Un clic per famiglia | Niente gruppi misti, due livelli da allineare |
| Colonna testo per più "momenti" | Estendibile | Gli altri momenti sono fuori scope; più mappature |
| Prezzo party come tipo dentro `cost_items` | Nessuna colonna nuova | Serve l'handshake; si mescola ai costi |
| Conteggi party calcolati nel client di Scelte | RPC invariata | Righe di invitati fuori da Invitati (contrario agli aggregati di FEAT-2026-006) |

## Consequences
- **Positive:**
  - la regola regge al codice vecchio, al rollback e alle finestre di deploy;
  - con zero persone al party ogni numero è identico a oggi;
  - nessun handshake nuovo.
- **Negative:**
  - altre tre funzioni INVOKER e tre DEFINER ridefinite, da ricopiare con cura dall'ultima versione;
  - durante la finestra del deploy, il codice vecchio propone in Sala persone che il database rifiuta (con un errore generico).
- **Più difficile:**
  - ogni nuova RPC che fa sedere persone deve saltare i solo al party, come già salta gli sposi;
  - un altro "momento" (es. solo cerimonia) richiederà una colonna o un tipo nuovo.

## Compliance
- pgTAP:
  - vincolo e trigger su update diretto e su ogni RPC che fa sedere;
  - salti e conteggi nelle RPC di massa;
  - Annulla con posto libero e occupato;
  - chiavi esatte della pagina pubblica;
  - limiti dei prezzi party;
  - allowlist dell'audit.
- Contratto `old-client`: le liste di campi vecchie non toccano segno, prezzi e numeri party.
- e2e `degraded` (schema vecchio): nessun campo party scritto, totali come oggi.
- Review: ogni migrazione che fa sedere persone o tocca `guests`, `decision_options` o `location_estimates` va controllata contro questo ADR e ADR-0005.
