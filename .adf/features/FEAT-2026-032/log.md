# FEAT-2026-032 — decision log

## F0, 2026-12-25
- Request: third and last release of the new look (FEAT-2026-029): Percorso, Data e location, Regali, Guida, Opzioni, on phone and computer. The couple answered "Inizia a costruire", then "Vai avanti qui" (same session).
- Size L. Expected: no migration, no new dependency, no cost. "No old page left" is the goal of this release.
- Approved source: `design.md` of FEAT-2026-029 (sections 2-5, 10, 11, 15, "Logo e nome") and its computer drawings of Percorso, Data e location, Regali, Opzioni. Still to draw and approve: the phone versions and the Guide.
- Rule on real data: tests and pictures only on the local database, with invented data.
- Production needs its own yes.

## F2, 2026-12-25
- `design.md` (phone, Guide, sub-pages of Opzioni, nearly empty pages) and `plan.md` written. Pictures outside the repo.
- Coordinator accepts plan deviations 1-6: after "Fatto" the column stays on that task; `/scelte` opens the location, as in the approved drawing.
- Waiting for the couple: drawings, "In ritardo" in wine red with every overdue task, and the three questions of `design.md`.
- Gate A and B, 2026-12-25: the couple saw the drawings (phone and computer) and the four points (In ritardo in wine red with every overdue task; Adesso = 30 days, months closed on the phone; Invito al partner under Voi; first steps and guests' pages refreshed in looks only) and answered "Vai avanti così". T11 is in. Not the production release.

## F3, 2026-12-25
- T1 shared pieces; T2 Percorso, T3 Data e location, T4 Costi stimati, T5 Regali, T6 Opzioni, T7 Guida, T10 sheets and notices, T11 first steps and guests' pages: three developers in parallel on separate files. Every page compared by the coordinator with the approved drawings (390, 1024, 1440, 1920, full and nearly empty, some in dark).
- Reviews, one per part: code-1 (Percorso, Data e location), code-2 (Regali, Costi, looks), code-3 (Opzioni, Guida, emails). All closed, except REV-42 (accepted: the app needs scripts everywhere) and REV-41 in part (the Guide row comes first for a screen reader; Tab order follows the drawing where the browser supports it).
- REV-1, important: after a write lost by a weak signal, `router.refresh()` could make Next reload the whole page and lose the typed text. The same fault was live in Invitati (presence, sending, notices, email status). Fixed everywhere with `readAgain`: the page is read again only when the app answers.
- qa-1: three findings, fixed by the coordinator (title chip over the "Da ringraziare" filter, name of the month buttons, very long cost names).
- Decisions of the coordinator: on the computer "Costi a confronto" is a closed row under the cards (phone as before); date and location cards share one anatomy; options in order of creation; the "Scelta presa" line is for screen readers only from 1280 px; a change of filter in Percorso releases the pinned task (Persone unchanged); the Guide has no "?" button, it would open itself; the estimated costs page stops at 1200 px on a very wide screen.
- The temporary style rule of release 1 for hand-written cards is gone: no page needs it.
- "Messaggio" in the link sheet late by about 5 s in the test browser: only without a graphics card, on the live code too. With one (4 of 4) it is there in 0.35-0.5 s. Two tests wait longer; no product change.
- Local test database: about 15,000 invented weddings slow every read; the whole suite with 8 workers is not reliable here. Run with 4-5 workers in parts; the full run is the CI one, on an empty database.

## F4, 2026-12-25
- Docs: functional pages (also the in-app Guide), architecture, dated note in ADR 0016.

## F5, 2026-12-25
- PR 49. The couple saw the pictures (phone and computer) and answered "Si metti online": production approved for this PR once every check is green.
- First CI run: two red, two flaky, no product change needed. cache.spec: the task title is now twice on the same page (list and column), the checks on other people's data are unchanged. nuova-grafica: a guide table taller than a 320x700 screen cannot be wholly above the bar. nuova-grafica-2: amounts read before the rows arrived.
- Second CI run: all green, nothing flaky. Merged as 97fdd62a, live 2026-12-25. Looked at the live pages by navigation only, at computer and phone width; no runtime errors. The first opening of Data e location right after the release still showed its placeholder after 3 s; four later loads under 1 s. Cause not proven, probably the first start of the server.
- The scheduled run of 2026-12-25 on main had failed on the nuova-grafica-2 amounts check, corrected in this PR.
