# FEAT-2026-036 — Compiti che si completano da soli: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| Roadmap R-21, approved with "Ok"; night instruction in `log.md` (no questions, choices listed for the morning) | R-21 | M | draft, 2026-12-25 |

## Goal
A task already solved elsewhere in the app does not stay "da fare". The couple sees why it is closed and can take it back with one tap.

## Scope
- **In:** 12 generated tasks recognised from facts in the database (table below); the reason in Percorso; reopening for good; the same state in Percorso, Home, Data e location and the couple's emails; a notice when the app has closed something; the Guida.
- **Out:** tasks written by the couple; tasks the app cannot verify; new tasks or a new catalogue; reopening or closing anything the couple marked by hand; a switch to turn the feature off.

## Recognised tasks
Key = `tasks.template_key` (`src/content/milestones/it.ts`). "List" = live guests, spouses excluded.

| Key | Task | Fact that proves it |
|---|---|---|
| `scegli-il-rito` | Scegliere il rito | `weddings.rite` is civile, religioso or simbolico |
| `scegli-data-e-location` | Scegliere data e location | both decisions `date` and `location` are `taken` |
| `definisci-budget-iniziale` | Fissare il budget iniziale | the latest `budget_versions.total_cents` is above zero |
| `conferma-location-e-caparra` | Confermare la location e versare la caparra | the Soldi item linked to the **chosen** location is `agreed` and has a paid payment of kind `deposit` |
| `invia-partecipazioni` | Spedire le partecipazioni | everybody in the list, at least one, is behind a live link whose invitation was sent (chat, video or email that left): "Da mandare" is 0 in Inviti |
| `lista-invitati-preliminare` | Fare la lista preliminare degli invitati | the same fact: a list invited to the last person is written |
| `raccogli-conferme` | Raccogliere le conferme degli invitati | everybody in the list, at least one, has an answer in `rsvp_responses` |
| `organizza-tavoli` | Organizzare i tavoli | everybody in the list, at least one, has a table, except who said no or comes only to the party |
| `apri-lista-nozze` | Aprire la lista nozze | the list is shown to guests (`gift_settings.visible`, on by default) and has at least one live gift |
| `scegli-musica`, `scegli-fiori-allestimento`, `scegli-fedi` | Scegliere musica e intrattenimento / fiori e allestimento / le fedi | in the Soldi category of the same key at least one `agreed` item has a supplier, and no item is still `planned` |

**Looked at and left out**, because the fact would be a guess:

| Task | Why |
|---|---|
| `save-the-date` | It is sent with no recipients: the app knows one send, not that everybody has it. FEAT-2026-028 (AC11) already offers "Segna la tappa come fatta" after the first send; it stays |
| `scegli-testimoni` | The app does not know how many you want |
| `prenota-foto-e-video`, `scegli-abiti`, `prenota-viaggio-nozze`, `ordina-partecipazioni` | One agreement can be half of the task (photographer without videomaker, one suit of two) |
| `biglietti-ringraziamento`, `prepara-saldi-fornitori`, `chiudi-conti-budget-finale`, `numero-finale-e-menu` | The app knows only the gifts and payments that were written, or the step happens outside |
| The other 30 | Nothing in the app proves them |

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| Partner with write on Percorso | see the reason, reopen, mark done | — |
| Partner with read on Percorso | see the same state and reason, also without access to Invitati, Soldi or Regali | reopen (refused by the database, as today) |
| Anyone else | nothing | learn any fact |

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | When a fact in the table is true, its open task is under "Fatti" at the next page opened, without a tap. One missing piece (one guest not invited, one item still "Previsto") leaves it open. |
| AC2 | The task says why, in the list and in its detail: "Fatto: avete scelto la data e la location", with a link to the page that shows it. A task marked by hand looks as today. |
| AC3 | "Riapri", or the checkbox, brings it back with one tap. From then on it never closes by itself again, for both partners and on every device, even if the fact changes and comes back. The same holds for a task marked by hand and then reopened. "Annulla" right after "Fatto" is not a reopening: it puts everything back as it was. |
| AC4 | If the fact is no longer true, a task closed by the app is "da fare" again with its deadline. A task marked by hand stays done. |
| AC5 | On the day of release no task changes status, title, date or notes in the database. A task last reopened by hand before the release stays open. When the app has closed something, Percorso and Home say so until it is read, on each device. |
| AC6 | Percorso (groups, index, suggestions, preview), Home ("Da fare adesso", "Poi", "Attività"), and the dates that would move in Data e location all count the task as done. |
| AC7 | A task closed by the app is in no reminder and not in the Monday "da fare"; reopened, it is again, by the usual rules. If the check fails the email leaves as today. |
| AC8 | A partner who can only read sees the same state; another wedding's facts change nothing. |
| AC9 | Phone and computer, 320 px to 1680 px, light and dark: nothing sideways, aligned, axe clean. Without the new database function the app works as today. |

## Business rules and edge cases
| # | Rule / case |
|---|---|
| BR1 | What the couple did by hand always wins: done stays done, reopened stays open. |
| BR2 | The state is worked out when it is read; the app never writes "fatto" on a task. |
| BR3 | A new guest without an invitation, an answer or a table reopens the tasks about the list: it is true again that something is missing. Marking the task by hand stops this. |
| BR4 | An invitation "Da rimandare" counts as sent. Links that expire after the wedding, or a passed deadline, do not reopen anything. An email that failed, or whose outcome is not known, does not count. |
| BR5 | A deposit recorded as "Altro", or a location item written by hand without the link, is not recognised: the task stays open. |
| BR6 | A category renamed by the couple keeps its key and still counts; one of their own does not. Cancelled and deleted items are ignored. |
| BR7 | Deleted tasks stay deleted. A restored one follows the rules again. |
| BR8 | No "Fatto il" date for a task closed by the app: the app knows that it is true, not since when. |

## Non-functional requirements
One additive migration, no new dependency or service. One more read, in parallel, for Percorso, Home and the date page. The function returns task ids only: no name, amount or date leaves it.

## Questions, with the answers chosen for the developer
| # | Question | Answer chosen |
|---|---|---|
| Q1 | The fact becomes false again? | The task is open again (AC4) |
| Q2 | Worked out when reading or written? | When reading: no data changes and going back to the previous version restores everything |
| Q3 | Facts already true on the day of release? | The tasks appear done with the reason, and a notice says how many and which; nothing is written on them |
| Q4 | Tasks you had already reopened by hand? | They stay open. A quick "Annulla" of the past looks the same, so those stay open too |
| Q5 | Does one supplier close the task of its category? | Only for music, flowers and rings (not catering: the cake is in the same Soldi category), and only with nothing still "Previsto" there |
| Q6 | Does the first save the date close its task? | No, you mark it as today (approved in FEAT-2026-028) |
| Q7 | Do written guests close "Fare la lista"? | No: one name is not a list. It closes when everybody listed has the invitation |
| Q8 | A line in Novità for each task closed? | No: Novità tells what the partner did; the notice is enough |
| Q9 | A switch to turn it off? | No: "Riapri" does it task by task |
