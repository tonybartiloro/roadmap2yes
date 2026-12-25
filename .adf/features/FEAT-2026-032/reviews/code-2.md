# FEAT-2026-032: code review, part 2 (Percorso, Regali, Guida, first steps, guests' pages), round 1

Verdict: **changes requested** (1 blocking, 0 should, 4 minor)
Scope: `git diff b7c4a6df..HEAD` on the paths of part 2. Uncommitted files of other developers ignored.

## Findings

| ID | Severity | Evidence | Scenario | Suggested fix | Response | Closed |
|---|---|---|---|---|---|---|
| REV-20 | blocking (AC7) | `src/features/timeline/use-task-writes.ts:136,152-157,245,273`; `:300`; also `src/features/gifts/ReceivedPanel.tsx:76` | Tick "Fiori", look at "Musica", the server answers `ok:false`. The toast says only "Non sono riuscito a salvare. Riprova.", the tick rolls back unseen, and the message reads as if it were about "Musica". Same for delete, restore, "Va bene così", suggestions and "Annulla". Only the no-answer path names the task, although the comment at `:56` says every message does. A lost "Ignora" says "la scelta sul suggerimento", with no name. The test covers only the rejection. | As in Regali: `toast.error(message, { id, description: «title» })`; give `error` and `simple` the name; put the milestone title in `dismiss`; in `ReceivedPanel` onResolved pass the giver. Add a test with `ok:false` after changing row. | Regali line, developer C: fixed. `ReceivedPanel` onResolved now goes through `fail` with the giver of the conflicting row (description "Regalo di …"); test `received.test.tsx` "Salva comunque rifiutato". The Percorso lines are not mine. / Percorso (A): fixed in fb72c1cf. Words unchanged, the title goes in the toast description on every refusal (write, create, acknowledge, accept, Ignora, Annulla, conflict retry); the lost Ignora message names it. ok:false tests for the tick and Ignora. | |
| REV-21 | minor | `use-task-writes.ts:133,307-323` | Two writes of one task before the first answer (tick from the row, then "Modifica" and "Salva"), partner changed it: two queued conflicts. "Salva comunque" on the first saves v7; the second retries with v6, conflicts with my own write and the dialog says that **I** "ha modificato". | In `forceSave` retry with `Math.max(info.currentVersion, known.current.get(task.id) ?? 0)` (`known` holds only this session's writes). | Fixed in fb72c1cf: the retry uses the newest of the conflict's version and this session's own. Test. | |
| REV-22 | minor | `TaskDetail.tsx:166`; `PercorsoScreen.tsx:522` | Desktop, keyboard: "Fatto" in the column. The focused button becomes `disabled`, so focus falls to the body; the row is now in "Fatti" (closed), so "Torna alla lista" then does nothing. | `aria-disabled` plus a guard, as `VisibilitySwitch`; in `onBack` fall back to `focusTitle()` when the row cannot take focus. | Fixed in fb72c1cf: Fatto/Riapri uses aria-disabled with a guard; Torna alla lista goes to the row, else the group title, else the page title. Tests. | |
| REV-23 | minor (question) | `src/components/use-column-item.ts:64-67` | "Fatto", or just "Modifica" then "Annulla", pins the task. A later filter change that hides it leaves it in the column with no row. Plan, Scostamenti 3, says the first visible one is taken when the user changes the filter. | Drop the pin when `filtered` (it also changes Persone: say if that is wanted as is, and record it). | Fixed in fb72c1cf: option `releaseHidden` of useColumnItem, on in the Percorso only; Persone unchanged. Test. | |
| REV-24 | minor | `GiftsScreen.tsx:153` with `ReceivedPanel.tsx:268`; `ItemsPanel.tsx:217,302` | Below 1024 px "Mostrali", or deleting the last gift, moves focus to an `h2` that is `sr-only`: no visible focus (WCAG 2.4.7). Before, the title was visible. | Show the heading on focus (`max-lg:focus-within:not-sr-only` on the wrapper) or focus a visible element. | Fixed (developer C): below 1024 px the title row of both columns (`TAB_TITLE` in `gifts/list-card.ts`) is sr-only only while it has no focus; with the focus it shows as a ringed chip, out of the flow, so the page does not move. Not checked by eye in a browser. | |

## REV-1 (known): callers here
Every no-answer path goes through `readAgain` (`use-task-writes.ts:113`, `PercorsoScreen.tsx:305`, `gifts/write.ts:19`), none refreshes by itself, so the fix in `lost-write.ts` covers them. What the reload would drop: the message, the Percorso conflict queue, and the typed values of the gift sheets and dialogs (no local draft; `TaskForm` has one).

With the uncommitted `lost-write.ts` (not part of this review) 4 tests that expect an immediate refresh fail: `PercorsoColumn.test.tsx:166`, `gifts/screen.test.tsx:386`, `received.test.tsx:570`, `items.test.tsx:1102`. The other 429 pass. The untracked `zz-tmp-*.test.tsx` files must not be committed.

## Checked and fine
- Percorso: writes and conflicts stay bound to their task (screen always mounted, keys per task, serial versions); the queue loses none (cancel is blocked while saving); optimistic state rolls back; partner changes do not switch the column; a deleted task hands over with 800 ms deafness.
- `?compito=`: wrong or deleted id ignored and address cleaned; no sheet on a computer; a hidden task is shown in the column as the phone sheet does today.
- Groups: every open task once, late ones only in "In ritardo"; Rome date; months across the year; 30/90 thresholds unchanged (`group-tasks.ts` untouched); late, done and total match Home `taskProgress`.
- Preview: no write control in rows, column or sheet (the empty-state "Aggiungi" with no tasks at all predates this).
- No function lost; the scenario picker moving under the reference hides nothing.
- Hydration, ids, one visible `h1`: fine.
- Regali: totals and thank-you counts from the same domain function; filter and paging unchanged; `VisibilitySwitch` follows fresh data and never writes by itself; busy flags released in `finally`; limits hold on the header "+".
- Guida: links, unknown pages, index current entry, focus on the title, one `h1` per width.
- First steps and guests' pages: classes only; no text, state, action, order or accessible name changed. `RsvpPersonCard` selection keeps check icon, border and tint.
- Needless complexity: nothing worth a change.

## AC coverage (part 2, static and unit)
AC2, AC4, AC5, AC8 met (`PercorsoColumn.test`, `view.test`, gifts tests); AC7 not met for Percorso error messages (REV-20). AC3, AC9-AC12 need the browser run (T8).

## Questions for the developer
REV-23: should a filter change release a pinned item?
