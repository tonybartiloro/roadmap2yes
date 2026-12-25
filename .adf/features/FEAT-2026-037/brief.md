# FEAT-2026-037 — Programma della giornata per gli invitati: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Può vedere la pagina con il programma ma non può proporre o vedere info sulla navetta perché non ci sarà" | R-22 | M | proposed 2026-12-25 (answers chosen for the developer, see Decisions) |

## Goal
Who said yes finds in their own link what happens and when: arrival, ceremony, dinner, party. The couple writes it once, sees exactly what guests will see, and decides when to show it.

## Scope
- **In:** a page where the couple writes the moments of the day (time, title, who sees it, optional place and note); the preview for the two kinds of guests; one switch to show it; the programme on the guests' page after the yes; a link from the Percorso step "Scrivere il programma della giornata"; the Guida.
- **Out:** songs, shuttle (developer, 2026-12-25); sending the programme by email or chat, notices when it changes; add to calendar, print, map link; the programme inside "Manda una prova"; closing the Percorso step by itself (FEAT-2026-036 can add it later); a private timetable for the couple and the suppliers; a public site.

The app has **no timetable today**: "Godetevi la giornata" in Home shows only hour, place and who comes, and the Percorso step is a to-do with an advice. Nothing the couple already wrote (notes, tasks, times) is copied to guests.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| Partner with write on Invitati | write, change, delete, show and hide | — |
| Partner with read on Invitati | see the page, the state and the preview | change anything |
| Guest with a working personal link, after a yes | see their own part | see the other part, or that it exists; change anything |
| Anyone else | nothing | — |

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | From Inviti, and from the Percorso step, the couple opens "Programma della giornata" and adds a moment with time and title (required), who sees it, place and note (optional). They can change and delete it, with "Annulla" for about 10 seconds. |
| AC2 | The moments are always in order of time by themselves. Times from 00.00 to 05.59 come last, under "Dopo mezzanotte". |
| AC3 | Each moment is for "Tutti", "Solo matrimonio" (who is invited to everything) or "Solo party" (who is invited only to the party). A new one starts as "Solo matrimonio", so nothing reaches the party guests by mistake. |
| AC4 | On the same page the couple sees what guests see, with the same drawing, for "Chi viene a tutto" and for "Chi viene solo al party", also before showing it. |
| AC5 | Guests see it only when the switch "Mostra il programma agli invitati" is on; it starts off. Turning it on asks for confirmation; turning it off hides it from the next opening of the link. |
| AC6 | On the personal link the programme appears after at least one yes: right after sending the answers, without reloading, and at every later opening, also when answers are closed. With only no, or no answer, the page has no programme and the data sent to the browser do not contain it. |
| AC7 | Who is invited only to the party gets only "Solo party" and "Tutti" moments. Nothing on the screen or in the data says there is more: no count, label, gap or hint. |
| AC8 | With nothing written, with the switch off, or if the programme cannot be read, every guest page is exactly as today and answers still work. |
| AC9 | Phone and computer, 320 to 1680 px, light and dark, few and many moments, long texts: one aligned vertical timeline, nothing sideways, no icon stacked on words, axe clean; it works without JavaScript too. |

## Business rules and edge cases
| # | Rule / case |
|---|---|
| BR1 | **Group link with mixed answers.** The link shows the union for the people who said yes; a no counts for nothing. Marta (everything) no and Mario (only party) yes: only the party part. |
| BR2 | **Group link with both kinds.** The moments of who said yes in one timeline; those not for all say for whom ("Per Marta e Luca"), whatever the other kind answered. In such a link Mario reads the others' part, as today he already reads "Invito: tutto" beside their names. To keep it from him the couple gives him his own link ("Ognuno per sé" or "Scegli tu"). |
| BR3 | A yes written by the couple counts as one sent by the guest. A yes changed to no takes the programme away at once. |
| BR4 | **Change of date.** The programme holds times, not dates: the day shown is always the chosen one, and is left out when none is chosen. |
| BR5 | **Change of location.** An empty place means the wedding's location, already at the top of the page, which follows the choice. A place written by hand does not follow: the field says so. |
| BR6 | The times of the invitation (Inviti → Ora) are proposed for "Cerimonia" and "Party" when the programme is empty; after that the two are independent, and changing one never changes the other. |
| BR7 | Texts: title 1–80 characters, place up to 120, note up to 300. At most 40 moments. Two moments at the same time stay in the order they were written. |
| BR8 | While it is on, every save is seen by guests at their next opening; the sheet says so. Deleting the last moment makes the section disappear. |
| BR9 | Two partners on the same moment never overwrite each other: the usual conflict dialog. |
| BR10 | The programme follows the link: revoked, replaced or expired (30 days after the date), it is gone with the rest of the page. |
| BR11 | The texts may contain names: they never enter the change log, Novità, logs or emails. |

## Non-functional requirements
Additive migration only; no existing function, table or row changes. Public read in the style of ADR-0003 (server key only, closed set of keys). One more database call when a guest who said yes opens the page, none for the others. No new dependency, service or cost.

## Decisions (taken for the developer, to be confirmed in the morning)
| # | Question | Answer chosen | Why |
|---|---|---|---|
| D1 | Where is it written? | own page inside Invitati, reached from Inviti | the menu is full; it is part of what guests receive |
| D2 | What does "Solo party" mean? | who is invited only to the party sees it; who comes to everything does not (e.g. "Vi aspettiamo all'ingresso del giardino"). The party itself is "Tutti" | the three choices are about who reads, and the preview shows it |
| D3 | Starting value | "Solo matrimonio" | a forgotten choice hides too much, never reveals too much |
| D4 | Is the time required? | yes | it gives the order by itself; no dragging |
| D5 | Does a guest know the programme before the yes? | no, not even that it exists | R-22 "si vede solo dopo il sì" |
| D6 | A notice to guests when it changes? | no | it would need messages; the page is always up to date |
| D7 | Calendar and print? | no | a file download is unreliable inside WhatsApp's browser; it needs its own address to protect |
| D8 | Title for guests | "Il programma", without "della giornata" | the same words for who comes only in the evening (AC7) |
