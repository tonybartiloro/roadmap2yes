# FEAT-2026-032: code review, part 3 (Opzioni, boxes and sheets, fixes to findings), round 1

Verdict: **changes requested** (0 blocking, 1 should, 5 minor)
Scope: `d0fd3d59`, `7f02dbe7`, `e6c6eb8e`, `6307188b`, `b23bd816`, `f8d9f33c`, `494000f4`, `de54a923`, `fb72c1cf`, `3145fa1d`, `6f2957e7`. Read-only, no browser or build.

## Findings

| ID | Severity | Evidence | Scenario | Suggested fix | Response | Closed |
|---|---|---|---|---|---|---|
| REV-40 | should (AC3) | `src/features/email-texts/EmailTextForm.tsx:103-108,343-350` | Load or reload `/altro/testi-email/invito` at 1280 px or more. The server draws the tabs and one column; after hydration `useMediaQuery` turns true, the tabs vanish, the fields move up, shrink to half width and the preview appears. Plan §1: the place is reserved by CSS. CLS not measured. | Do the layout with classes (`xl:grid-cols-2`, `xl:hidden` on `TabsList`, room for the preview column) and let the query only decide what is mounted. | Fixed. Columns and hidden tabs are now `xl:` classes, so the server page already has them; the query only decides what is mounted and how it is named. CLS measured with PerformanceObserver on `/altro/testi-email/invito`: 0.0018 at 1280, 0.0017 at 1440 (photos in scratchpad/foto3/T6/rev3). | |
| REV-41 | minor (a11y) | `src/app/(app)/altro/page.tsx:52-75` | Desktop, keyboard: the DOM order is the phone's (Guida, then the groups), the grid draws Guida under them (`lg:order-*`). Tab goes to the bottom row, then back to the top (WCAG 2.4.3; D §13). | Make the DOM follow the desktop order where the two differ (e.g. render Guida twice, one per width, as `HubCards` hides), or record the deviation. | One copy of the Guida row cannot have two DOM places without moving it after hydration (a shift, and two DOMs), so the DOM stays the phone's. Added `lg:[reading-flow:grid-order]`: in Chromium Tab now goes through the three groups, Guida, Info, Esci (checked at 1440). Deviation that remains: browsers without `reading-flow`, and screen reader reading order, meet Guida first. | |
| REV-42 | minor | `auth/AccountForms.tsx:36,87`; `invitations/InviteForms.tsx:145-379`; `settings/PartnerEmailForm.tsx:24`; `email-service/EmailServiceView.tsx:62` | Submit before hydration. Before, `useActionState(serverAction)` gave the server-drawn form a real POST. A client wrapper gives `action="javascript:…"`: React queues the submit and replays it after hydration (`react-dom-server.edge.production.js:849-910,1168`). If the scripts never arrive (weak signal), the tap does nothing and nothing says so. | Either accept and record it, or pass the server action until hydrated: `useActionState(useHydrated() ? answered(…) : action, IDLE)` (to verify in the browser with `beforeHydration`). | accepted by the coordinator: the whole app needs scripts | |
| REV-43 | minor | `notifications/PreferenceSwitches.tsx:39-49`; `invitations/answered.ts:13-14` | The answer is lost but the write landed. The switch goes back to the old value and says "Controlla": the screen shows the wrong one, and `useState(initial)` never follows new data. Invite state and email service status also stay old: nothing is read again. | `readAgain(() => router.refresh())` on a lost answer; let the switches follow `initial` when it changes (as `VisibilitySwitch`). Keep the message in a toast if the refresh can unmount the form. | Fixed. A lost answer of the switches, account, invite, partner email and service forms reads the page again with `readAgain`; the switches follow `initial` when it changes; invite forms also say it in a toast, since the read can take the form away. Tests: `PreferenceSwitches.test.tsx`, `invitations/answered.test.ts`. | |
| REV-44 | minor | `invites/couple/EmailAllDialog.tsx:345-346` with `email-run.ts:288-290` | "Manda a tutti", the connection drops: the run halts with `DROPPED`, `onEnd` calls `router.refresh()` at once. Next then loads the whole page anew (or the browser's error page) and the report of who got the email is gone. Same pattern as REV-1; `6f2957e7` fixed only the single send. Predates this feature. | When the run halted as dropped, `readAgain(() => router.refresh())`. | Fixed. A run halted as dropped reads with `readAgain`, the report stays; sending untouched. Test in `email-ui.test.tsx`. | |
| REV-45 | minor | `rsvp/SplitGroupSheet.tsx:281`; `invites/save-the-date/SentList.tsx:118`; `invites/couple/SentInvites.tsx:199`; `globals.css:86` | Dark mode: `--card-shadow` is none and the sheet is `bg-card` too, so these cards have no edge at all. In "Dividi il gruppo" each card is one invitation: who goes with whom is told only by the headings. Light mode has a very faint edge. | `bg-muted` as the other notes, or an edge as `CHOICES_CARD` does in `SettingsForm`. | Fixed with `dark:border dark:border-border` on the three lists of cards; light is unchanged. Not looked at in a browser. | |

## Earlier findings

| REV | State |
|---|---|
| REV-1 | closed. `readAgain` refreshes only after a 2xx; retries are finite, then wait for `online`; overlapping calls give at most some extra refreshes; a call after unmount is harmless; a refresh keeps client state. Residual, accepted: the probe is a static file, so it can answer while functions do not. |
| REV-2 | closed (`sending` kept by the frame, test) |
| REV-3 | closed (`useWatching`, `ask` says it once) |
| REV-4 | closed (moved to `src/components/`) |
| REV-20 | closed (every Percorso refusal and the gift conflict retry carry the name) |
| REV-21 | closed (`latest(task.id, …)` on the retry) |
| REV-22 | closed (`aria-disabled` with guard; `backToList` fallbacks) |
| REV-23 | closed (`releaseHidden`; the render-phase update picks the first visible; Persone unchanged) |
| REV-24 | closed by reading (`TAB_TITLE`); not seen in a browser |

## Checked and found fine
- Unit tests of the touched areas: 164 files, 2805 passed. Typecheck, lint, e2e not run.
- `use-invite-send`: `tracked` is `ask` plus a flag, `reread` replaces `refresh`; the request still leaves in the tap. Counting, taking back, retry and recipient are unchanged. `use-presence-actions`, `SplitGroupSheet`, `DateNotice`, `EmailStatus`: only when the page is read again changes.
- Opzioni, secrets: nothing secret prefilled, logged or echoed; lost messages are fixed texts; the mailbox password and access code of the service are cleared after a lost answer too. Account and temporary codes stay in the field after a lost answer, as after any refusal.
- Permissions, server actions, invite states and conditions (none, pending, expired, accepted, partner absent): unchanged. Forced code change: no index, no Back.
- Lost writes in Profili, Impostazioni (also budget and "Salva comunque"), account and invite forms, service: named, button free. Redirects still pass through `attempt`.
- `e6c6eb8e`: classes only. Dialog, alert dialog and drawer keep size limits, scroll and focus trap; only border and shadow change.
- `6307188b`, `b23bd816`: classes only; text, value, state and accessible name of the guests' buttons unchanged.

## Questions for the developer
None.
