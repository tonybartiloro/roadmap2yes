# FEAT-2026-038 — Suggerimenti per i tavoli: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| Roadmap R-23, "3. Ok"; night of 2026-12-25 without questions | R-23 | M | draft, answers chosen by the architect for the developer |

## Goal
The couple starts from a proposal of who sits where instead of from zero, sees it before anything changes, and keeps only what they like.

## Scope
- **In:** "Proponi i posti" in Tavoli (Elenco and Sala); a proposal for the people without a table, at the tables that already exist; preview by table; accept all, some tables or some people; one "Annulla"; the Guida.
- **Out:** creating tables or changing capacities; moving who already has a table; choosing the seat number; "keep these two apart" rules; diets; saving a proposal for later; any external service.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| Partner with write on Invitati | ask, accept, undo | — |
| Read-only member | nothing new (no button) | ask or accept |

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | "Proponi i posti" is beside "Crea tavolo" in Elenco and Sala, on phone and computer. Asking writes nothing; closing the preview leaves everything as it was. |
| AC2 | Only people without a table are proposed, when they said yes or have not answered. Never: who said no, who comes only to the party, the spouses, deleted people. |
| AC3 | Who has a table stays there, with the same seat. No table goes over its capacity; infants and children count as one seat. |
| AC4 | A group that can fit at one table is never divided. A group larger than the largest table is divided over as few tables as possible, and the preview says so. A child is only proposed at a table with an adult of the same group. |
| AC5 | The preview shows, table by table, who would arrive, who is already there and the seats ("7 / 8 posti"); then who is left out and why, and how many more seats are needed. |
| AC6 | A whole table or a single person can be taken out and put back; the others do not move. "Fai sedere N persone" writes exactly the people still ticked. |
| AC7 | The acceptance is all or nothing. If meanwhile a person, a table or an answer changed so that the proposal no longer holds, nothing is written and a new proposal is shown, with a sentence that says so. |
| AC8 | One "Annulla" (10 seconds) takes away the whole acceptance. Who was moved to another table in the meantime stays there, and the message says it. |
| AC9 | Same data, same proposal, whatever the order they arrive in. It is computed in the app: no guest data leaves it. |

## Business rules and edge cases
| # | Rule / case |
|---|---|
| BR1 | Tables used: live, with a capacity and at least one free seat. Not used: Tavolo degli sposi; tables without capacity ("Tavolo 4 non ha la capienza"); full or over-capacity ones. The app has no "locked" table: to keep one out, untick it. |
| BR2 | Free seats = capacity minus everyone at the table, also who is "Senza posto" there and who later said no: their seat is taken until the couple removes them. |
| BR3 | "Without a table" is what the app already calls so: also who was at a deleted table. |
| BR4 | Part of a group already seated: the rest goes to that table if all of them fit, otherwise together to another one, with a note. |
| BR5 | People without a group go last: first where their side already sits, never alone at an empty table while another has room. |
| BR6 | A child or infant without an adult of the group at a table, or without a group, is left out: the couple chooses. |
| BR7 | Witnesses are guests like the others. With "Fai sedere i testimoni qui" on, they are left out: their place is the Tavolo degli sposi. |
| BR8 | A divided group: people with the same last name together when possible, parts of similar size, nobody alone when it can be avoided; if it does not fit even divided, all of it is left out. |
| BR9 | Side ("lato") is only a preference between tables that both fit. Diets are ignored. |
| BR10 | Seat numbers are given by the database as today: lowest free first, members of a group one after the other. "Cambia posto" changes them. |
| BR11 | Nobody to seat, no usable table, answers not readable: the preview says it and offers no acceptance. |

## Non-functional requirements
No existing row changed by the release. No new dependency or service. Under 100 ms for 300 people and 40 tables. 320 to 1680 px, light and dark, axe clean.

## Questions, with the answer chosen for the developer
| # | Question | Answer |
|---|---|---|
| D1 | Count who has not answered? | Yes, marked "in attesa": tables are planned before all answers arrive. They can be unticked. |
| D2 | Create the missing tables? | No. The app says how many seats are missing and offers "Crea tavolo", the form of today. |
| D3 | Divide a family when no table has room for all? | No, it is left out with the reason. Only a group larger than the largest table is divided. |
| D4 | Use the Tavolo degli sposi? | Never: who sits with you is your choice. |
| D5 | If the partner changes something while the preview is open? | Nothing is saved and the proposal is made again. Changes that do not affect it (another free seat, a phone number) do not block. |
| D6 | Show seat numbers in the preview? | No, only the table: unticking someone would renumber the others. |
| D7 | Move people who sit "Senza posto" over the capacity? | No: they have a table, and the existing notice already points at them. |
