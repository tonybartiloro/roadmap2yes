# FEAT-2026-026 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-22
- Request: R-19, added to the roadmap with the developer's yes ("Sì, parti") after four rounds of prototype.
- Size: L — third-party personal data (guest names inside files), public page, migration, file storage, a new client dependency (three.js). One feature, built in steps.
- Team: product-owner, designer, architect, developers, qa-engineer, reviewer (plus the security round), technical-writer, release-manager.
- Prototype (local only, git-ignored): `.adf/state/inviti-prototype/` — `kit.js` (texts from data, foil, helpers), `wedding.js`, `fiori.js`, `soiree.js` (scenes; each is a pure function `update(t, time, camera)`), `main.js` (stage), `index.html` (page with texts panel), `bench.html` (MP4 frames + GIF made in the browser). Fake names only.

## Decided by the developer with the prototype — 2026-12-22
- Styles. Wedding: Ceralacca, Fioritura, Fedi. Party: Nero e oro, Champagne, Luci in giardino. Velo, Intaglio, Filo d'oro, Grand Hotel, Lanterne, Vinile dropped.
- Four colour schemes per style, chosen by the couple (names in the prototype's `palettes`).
- Wedding: elegant. Party: festive but elegant; no balloons, nothing "trash" (mirror ball, neon and fireworks were rejected).
- The wedding invitation goes to everybody except the party-only guests, who get the party invitation.
- Texts editable by the couple and filled automatically from the couple's names, date and location.
- The first-named partner is chosen by the couple (in their own invitations her name comes first).
- The animation plays inside the email, with a button that opens it in the browser; in WhatsApp/Telegram it must play in the chat.
- Each family's names must be inside the animation also in the email and in the chat, not only on the page.

## Measured with the prototype — 2026-12-22
- Chrome on the developer's Mac: 309 H.264 frames at 720×900 (~5 MB) plus a 360×450 GIF (1.2-2.1 MB) per group in 3-4 s. Not tested: MP4 container, Safari, phones.
- Page: 60 fps in a phone-sized viewport on the Mac; the developer saw no stutter on their phone.
- Supabase free plan (docs, 2026-12-22): 1 GB of storage, 5 GB egress + 5 GB cached per month.

## F1 round 1 — 2026-12-22
- Brief by the product-owner (16 AC, three releases: page, chat, email). Architect: 2 blocking, 8 should, 4 notes. Designer: 4 blocking, 7 should, 4 notes. All accepted except two details (DES-2: the animation loads right after the envelope, not after the tap; DES-11: GIF limit 1.5 MB target, 3 MB maximum). One-line answers at the end of `reviews/f1-*.md`.
- Coordinator decisions: "Invito superato" merged into "Da rimandare" with its reason; "Con il video" on by default in the queue; email and chat texts collapsed under "Messaggi".
- Open for the developer: Q1-Q7 in the brief, plus the test on both their phones before Gate B.

## Spike, first half (coordinator) — 2026-12-22
Page in `.adf/state/inviti-prototype/phone/` (local): makes a real MP4 (`mp4-muxer` 5.2.2, MIT) and a GIF, then shares them. Fake names.
- Chrome on the Mac: 6 styles in a row, 1.3-2.2 s each, MP4 4.4-5.3 MB, GIF 1.3-2.1 MB, every file opens (720×900, 10.3 s).
- Safari on the iPhone 17 Pro simulator (iOS 26.5): 6 styles in a row, 3.3-5.1 s each, MP4 3.0-3.7 MB, GIF 1.2-2.1 MB, every file opens; the system share sheet receives "invito, Video, 3,7 MB".
- Trap: `VideoEncoder.isConfigSupported` says yes to H.264 Main and High in Safari, but no frame ever comes out and there is no error. Baseline (`avc1.42e01f`) works. The code must try a few real frames, with a timeout, before choosing a format.
- Safari has no canvas `filter`: the soft relief is now drawn with canvas shadows (`blurred` in `kit.js`), same look in both browsers.
- Not tested: a real phone, Android, WhatsApp and Telegram, Gmail and Apple Mail, and speed on an older device (the simulator uses the Mac's processor).

## Gate A, first answers — 2026-12-22
- Confirmed: Q1 (one place), Q2 (two invitations behind one link in a mixed group), Q5 (email to every address, untickable).
- Changed by the developer: every sent invitation can be reopened as it was sent, with a preview before sending (→ frozen data, redrawn, no files); one single chat message (→ video with caption, text also on the clipboard); never the group name, always all the names; a group can be divided into several invitations ("Scegli tu"); nobody should answer by email.
- Phone test page dropped by the developer: they test in the app before real sending. Residual risk: a real phone may fail only when release 2 is built.
- Web search: sharing a file together with text is reported to lose the text on iOS Safari; nothing official about WhatsApp captions. Hence the clipboard.
- Still open: may a single invitation have its own style or colours? Proposed: no.

## Gate A approved — 2026-12-22
- The developer confirmed the corrected requirements; last question: style and colours are the same for every invitation of the same event ("No, uguali per tutti").

## F2 — 2026-12-22
- Plan by the architect (32 tasks: 16 page, 9 chat, 7 email; ADR 0010-0012 to write), final design by the designer.
- One round. QA: 3 blocking, 6 should. Product-owner: 2 blocking, 5 should, 3 notes. Designer: 1 blocking, 4 should, 3 notes. All six blocking accepted; partial rejections: `anon` keeps no right on `rsvp_page`; only two GIFs per PR in CI, all six nightly; the test page is public with example data only (WhatsApp's browser has no session).
- Found by the round: the order of names in a family is arbitrary today (same `created_at`), so invitations get adults, children, infants plus "Sposta su / giù"; a link already sent survives when people join or leave its invitation.
- Decided by the team: switch off = no video and no email, link as today; email sender = the couple's names; `mp4-muxer` stays pinned (tested), `mediabunny` is plan B.
- For the developer at Gate B: D-A (trying in production after each merge, switch off; the group division is live at once), D-B (names order).

## Gate B, first answers — 2026-12-22
- Developer: no switch ("li vedono quando li invio"); Gmail plus Resend with an own domain, to choose between the two; no test page, they try with a fake guest that has their own email; names order confirmed.
- Applied: a link opens the invitation once it has been sent (`rsvp_links.invite_at`); older links keep today's page; test page and test sends removed; same email on Gmail and Resend, limits 300 and 80 per 24 h, both configurable. 33 tasks (17 + 9 + 7).
- Consequence told to the developer: nothing turns all invitations off at once; the brake is today's page on any error, then Vercel's rollback.
- P5 stands: the chat text can be edited in the sheet only for "Manda solo il messaggio".

## Gate B, second answer — 2026-12-22
- Developer: the email service is chosen "non su Vercel ma con una config nell'app".
- Applied (new architect): Opzioni → "Servizio email", Gmail or Resend or off; credentials typed in the app, encrypted (AES-256-GCM, key derived from `RSVP_LINK_SECRET`), saved only after an accepted test. It becomes release 1, before page, chat and guest emails: 40 tasks (7 + 17 + 9 + 7).
- Checked on Vercel by name, values not read: `RSVP_LINK_SECRET` and `EMAIL_LINK_SECRET` exist in Production, `EMAIL_TRANSPORT` is absent. Nothing to add there.

## Gate B approved — 2026-12-22
- The developer approved the plan ("Approvo"): four releases, email service first. It covers commits, pushes of the branch, PRs and fixes; every merge (= production) needs its own yes.

## F3, release 1 (email service), first build — 2026-12-22
- E1-E6 built. Code review: 0 blocking, 4 should, 6 notes. Security review: 0 blocking, 5 should, 4 notes. QA: 73 tests and 14 e2e added, all green (e2e 3 times over), 2 should, 2 notes, 0 blocking.
- Coordinator decisions: refused credentials stop the emails (BR19 as approved); Gmail road only `@gmail.com` with a 16-letter app password; saving only through the server (`service_role`, after permission, access code and accepted test), so ADR-0010 needs a note; access code also for a changed address or reply address; test sends limited in the database; both partners told of every change (Novità and email); `service_role` reads only `id` and `wedding_id` of the table; guest limit field hidden until release 4.

## Release 1 ready — 2026-12-22
- Round 2: security and code approved; QA found a blocker born from the fixes (no form on a first opening), fixed (323ab76); 14 e2e green three times, 1844 integration and acceptance tests, 4811 pgTAP.
- Two real first names had slipped into five test files; replaced before any push. The published branch is a clean one with a single commit; the working branch stays local. From now on the name guard runs with `R2Y_REAL_NAMES` before every push, and every brief says the fake pair.

## Release 1 in PR — 2026-12-23
- PR 38 opened with a single clean commit (the first push had fake test keys that trip gitleaks; replaced with the developer's yes). Release 2 starts on `feature/FEAT-2026-026-pagina-invito`, stacked on it until the merge.

## Gate C, release 1 (email service) — 2026-12-23
- The developer approved ("Sì, metti online") after being told about R28. PR 38 squash 5047fa1, deploy dpl_3vd5eZ2h9theeTvszmB5i3LHCCX8, migration `20261222200000` applied, main CI ran only the plan. Checks: `/accesso` 200, protected pages 307, fake link 404, no runtime errors; grants in production as designed (`secret_box` selectable by nobody, `service_role` only `id` and `wedding_id`), no row yet.
- Left to the developer: create the mailbox and the app password, "Mandami una prova", switch on. First real send from Vercel on port 465.

## F3, release 2, in progress — 2026-12-23
- T0 golden (149 checks), T1 group division, T3 domain, T6 engine with Ceralacca and Nero e oro done. Weekday kept in the date as in the prototype; "Ci saremo" is not drawn (cannot be tapped); names scale on the visible frame approved.
- Release 2 built (T0-T13). Security round 1: 0 blocking, 3 should, 4 notes. Code round 1: 1 blocking (read on a half-saved file, already fixed in d79aead), 3 should, 6 notes. QA: 1 high, 1 medium, 1 low.
- Coordinator decisions: a personal link always follows its person (privacy; replaces PO-2's "the link stays with the invitation"); the couple's explicit names order wins everywhere; phrases with a missing date, time or place can be saved, only sending is blocked (BR5); names first on every card; "Rivedi l'invito" plays again; Fioritura and Fedi calmer than the prototype because the originals reached 6 and 10 flashes per second (shown to the developer on video).

## Release 2 ready — 2026-12-23
- Security round 2: SEC2-1…7 closed; SEC2-8 fixed (a link "stops" only when it opens nobody); SEC2-9 documented (removing a person does not close the link for the others, "Nuovo link" does).
- "Rispondi" appears as soon as the invitation can be read (5.4-7.3 s) while the animation goes on.
- Tests: pgTAP 5544, integration and acceptance 2278, invitation e2e 46/46; two e2e waited for the undo in the wrong way (test side), fixed and repeated 18/18.
- The agents stopped on the weekly usage limit near the end; the coordinator finished SEC2-8, docs and the e2e fix.

## Release 2 in PR, release 3 started — 2026-12-23
- PR 39 opened (one clean commit on main). Release 3 (chat video, archive, queue) starts on `feature/FEAT-2026-026-chat-video`, stacked on it until the merge.
- T16 done (a03f3e5, pgTAP 5680), T17 done (0df3c24, ADR-0013 proposed; T16 deviations accepted by the architect). Carry over: **T19** on `too_many_sent` nothing is written, the sheet must say the link does not open the invitation yet; **T23** real two-session concurrency (undo/undo, send/permanent deletion) and the new tables in `service-role-grants` integration and `qa_invites_security`; **T24** guide: a name typed by hand in the phrase or chat template stays after "Elimina definitivamente", ADR-0002 note: no audit on the two tables; **T25** `invite_unmark_sent` must refuse emails, `invite_sent_latest` must include them, cap checked before reserving.
- T18 done (05396fd, 43 tests): six styles in Chrome and WebKit, 12.3 s, 4.5-5.4 MB, 0.6-2.5 s to make on the Mac, 2.3-5.2 s on the iPhone simulator. Decision: after 60 s the design wins (propose the message only, keep preparing, with a hard stop); T19 changes the runner. T19 started. Only a real phone can prove: older phones, Android, the real share sheet, the caption in WhatsApp.
- T20 done (178f756, f9d074d). Decision: the LAST send to a person decides, of any channel; after "Manda solo il messaggio" nothing is to resend, because the link always shows today's data (AC12); this also holds for a person added later (BR11 applies to a last send with video). "Non c'era {nome}" replaces "Manca {nome}, aggiunta dopo".
- PR 39, first CI run red: 11 older e2e did not know the new screens, the scene tests and one axe test were too slow without a GPU. Only the invitation e2e had been rerun locally before the PR: from now on the WHOLE e2e suite runs before a PR, also with software rendering. Fixes in a separate checkout of the PR branch, to be cherry-picked here.
- T19 done (aee1bd2, fd7767a; unit 4255, integration 9/9, seen in Chrome at 320 and 390). Decisions: "Copia messaggio" counts as sent like "Copia link" unless this sheet has just sent; a `navigator.share` that never settles frees the lock and keeps the mark with Annulla. Accepted deviations: the text is editable in the sheet; "Manda solo il messaggio" opens WhatsApp where the browser cannot share. To check on a real iPhone: the request of the mark leaves while the share panel is open. T21 started, T22 after the two follow-ups.
- T19 follow-ups done (78822f1). T21 done (b0475f1, unit 4325, seen in Chromium). Being closed by its author: one live drawing per page, archive also from `LinkSheet`, `GroupHeader` prop. Decided: dead links stay under "Nessun link", no new filter. **For T23**, e2e made outdated by T21: `rsvp.invitati.spec.ts` 282-284, 298 (passes but proves nothing), 313, 314, 335; `inviti.couple.mobile.spec.ts` 606, 608, 617. T22 started. **To check on a real iPhone:** a share panel that never hides the page and never answers keeps sending locked until a reload.
- T22 done (f3aa946, 6a6769c; unit 4331, five recipients in a row in Chrome at 320 and 390). T21 open points closed (ce92aad). "Dividi il gruppo" of the queue wired by the coordinator. Confirmed deviation: with the video off the queue shows "Manda solo il messaggio" and "Copia messaggio", as the sheet, so every send leaves a copy; without couple names, today's three buttons. **For T23**, e2e made outdated by T22: `rsvp.tools.spec.ts` 83, 376-411, 442-466, 496-513, 616; `rsvp.couple.spec.ts` 364, 382; `cross-browser.spec.ts` 305-319; `inviti.couple.mobile.spec.ts` 785-798; `a11y.spec.ts` 407; `themes.spec.ts` 284 (lines of before the PR 39 fixes). To see in the browser: the queue with ce92aad. T24 and the reviews started.
- T24 done (f465a24). Decision (AC18, user: "vorrei vedere ogni invito com'è stato mandato"): Copia link, Condividi and WhatsApp of the "Link di" sheet must leave a copy in "Inviti mandati" too and clear "Da rimandare", when the invitation exists; to be built with the review findings, docs to follow.
- Release 3 reviews, round 1. Code (`code-3.md`): 1 blocking (REV3-1), 6 should. Security (`security-3.md`): 0 blocking, 2 should. Order of the fixes: T19's author REV3-1, 2, 4, 5 and SEC3-6; T16's author SEC3-1…5; then T22's author REV3-3, 4, 5, 6 (queue side); then T21's author REV3-7. SEC3-7 noted: `mp4-muxer` is deprecated in favour of Mediabunny; the pinned version works, a change would be a new dependency and needs the user's yes.
- PR 39 green on 28f8c0d (every job, new code on the old schema included). Waiting for the user's yes (Gate C, release 2). Release 3: code review approved (`code-3.md`, 15 findings closed), security findings closed, T23 running.

## Release 2 live — 2026-12-23
- User's yes (Gate C) received. PR 39 merged (squash 5a40008), deploy dpl_4p4p9r7zwquCfui9yvr1yN2nDqqt, migrations 20261223100000 and 20261223200000 applied. Checks: `/accesso` 200, protected pages 307, fake guest link 404, no runtime errors, RLS on every table, only SELECT to `authenticated`, nothing to `service_role`. No guest link exists in production yet, so there was no old link to compare.
- Open: a real phone and WhatsApp's browser (`manual-checks.md`).
- User, 2026-12-23: "apri la PR del video quando le prove sono verdi". Open the PR of release 3 without asking again once T23 is green; the merge still needs its own yes.

## Release 3 ready — 2026-12-23
- T23 done (`qa-4.md`): pgTAP 5835, unit 4382, integration and acceptance 2341, e2e 799 and 729 with software rendering, old schemas green, 12 real videos ok. 0 blocking, 0 medium, 2 low accepted: QA4-1 (Annulla ignored in the first 600 ms after a send in the queue), QA4-2 (no GPU: the page is still for about 5 s when the sheet opens).
- CI: the release 2 schema is tested too (`old-schema-2`). PR opened on the user's request; the merge waits for their yes.

## Release 3 in PR, release 4 started — 2026-12-23
- PR 40 opened (one clean commit on main). Release 4 (guest emails) starts on `feature/FEAT-2026-026-email-invitati`, stacked on it until the merge.
- T26 done (6f7a57d, d0389e2; 439 tests on its area, existing emails unchanged). For T28: `loadEmailService().sender.deliver(message)` → sent | stop(limit, configuration) | failed(address, refused, later, connection) | uncertain; `renderGuestInvite`, `guestInviteMessage` in `@/lib/email/templates`; settle `stop` as failed. Resend's daily quota resets at midnight UTC, ours is a rolling 24 hours: stricter, fine. Accepted: phrase, names and couple also as text in the email (images may be off). To try for real: mail apps, Mailpit (T30).
- T27 done (fafe429, aaba059): `createGifRunner`, `invito.gif` 360×450, 84 frames, 8.4 s, plays once, 1.4-2.4 MB over the 24 style and colour pairs. Decided: the 1.5 MB goal is not worth worse motion, the limit stays 3 MB. gifenc 1.0.3 (MIT, no transitive packages, no longer maintained: noted). Fedi is exactly at 2.5 flashes per second: do not make it livelier.
- T25 done (40dc54b; pgTAP 5988, races 9/9). T28 (route, preview, reads) started; the architect completes ADR-0013. T28 blocks a phrase with a missing time or place (BR5); "Manda a tutti" never sets `confirmed`.
- ADR-0013 completed (4d26825); deviations of T25 accepted. A Resend 403 must mark the service too: fix by T26's author (defect live since release 1, Resend only). Notes passed to T28. Carry over: **T29** no invented time when the service itself reports a limit, `confirmed` only from a single person's sheet, last send = newer of `latest` and `email_received`; **T30** shared address with a person added later, 403 → Home warning, deletion while an email leaves, release 3 code on M4 with emails; **T31** a name typed by hand in subject or text survives "Elimina definitivamente".
- User, 2026-12-23: the Gmail mailbox exists; the user is setting it up in the app.
- T28 done (06e3a73, 87acbbc; unit 4628, integration 30/30 with real Mailpit and a dropped connection), Resend 403 fixed (a5acee4). T29 started. The user's Gmail is on and tested in production.
- PR 40: green except `e2e-mobile` 1/2, where the new chat spec is too slow without a GPU (28m50s, 4 failed on time). QA cuts it, measured in CI-like conditions, in the separate checkout.
- T29 done (f52af55; unit 4712; two runs in Chromium with Mailpit, one email each for 5 people, stop, reload, second partner, dropped answer). Confirmed: "Da rimandare" and "already in chat" left out of "Manda a tutti" with a box to include them; an address that refused is left out until corrected; "Riprendi" only after more than one invitation by email; "Il link non funziona più" replaces "Link revocato". Reviews of release 4 started. **For T30:** `inviti.couple.mobile.spec.ts:138` outdated; axe needs `setLegacyMode(true)` with the preview frame; plan for no GPU in CI; `inviti.chat.mobile.spec.ts:236` failed once at 261, cause unknown.
- Release 4 reviews, round 1. Security (`security-4.md`): 0 blocking, 3 should (SEC4-1 settle by the sender's own session, SEC4-2 any 401/403 of Resend stops the service, SEC4-3 docs). Code (`code-4.md`): 1 blocking (REV4-1), 6 should. Fixes: T25's author SEC4-1 and 4; T29's author every REV4; then T26's author SEC4-2, 5, 6; SEC4-3 with T31; SEC4-7 noted.
- SEC4-1 and SEC4-4 fixed (092d187: one-time key, `private.invite_email_slots`, `invite_email_usage`), SEC4-2, 5, 6 fixed (f2897b1). Known limit: when Google asks to sign in from the browser (534 5.7.14) the emails stop but Gmail is not marked as refused, so Home does not warn if it lasts. **T31**: the guide says what to do (open the mailbox in the browser, then "Mandami una prova"); ADR-0013 records the key and the count; copies stay in Gmail's sent mail and Resend's archive (SEC4-3).
- PR 40, second push (6715a94): the chat spec takes about 190 test-seconds instead of 1050 in CI-like conditions, because the stand-in no longer moves pixels (`blitFramebuffer` was 4/5 of a video). The faster test showed that QA4-1, accepted as low, was a real fault: "Annulla" just after a send was ignored in silence, 16 times out of 16. Fixed in the app (412900b). Lesson: a tap refused in silence is never "low".
- Release 4: round 1 of the code review closed (7a68716, 0ce29b7), round 2 found REV4-11, 12, 13 (T29's author at work). T31 done (96ea297).
- REV4-11, 12, 13 fixed (92f2c88), with five more taps that were ignored in silence. Round 3 of the code review, round 2 of the security review and T30 started.
- Release 4: security approved (6ec894e), code approved with REV4-14 (00f2bea), fixed with REV4-15 (26848ed). T30 runs on it.

## Release 3 live — 2026-12-23
- User: "mettila online quando è verde non chiedermelo". PR 40 green on 86b71cf (every job, no flaky failure left), merged (squash 40a0731), deploy dpl_FntkWmEZF4i1LrnyU2rqnEPxqap7, migration 20261224100000 applied. Checks: `/accesso` 200, protected pages 307, fake link 404, no runtime errors, RLS on both tables, only SELECT to `authenticated`, no function for `anon` or `service_role`, Gmail still on.
- The yes covered PR 40 only: release 4 needs its own.
- Open: real iPhone and Android (`manual-checks.md` 21-27).
- T30 done (e301e9e, `qa-5.md`): pgTAP 6050, unit 4774, integration and acceptance 2391, e2e 828 with 2 that fail now and then, 753 with software rendering, old schemas green. 3 should: QA5-1 and QA5-2 (a tap right after "Annulla", live since release 3), QA5-3 (new). All fixed before the PR. CI: `old-schema-3` added.
- QA5-1, 2, 3 and the nits fixed (edfc529, 36737a7), code review round 4 approved with REV4-16, fixed with 17 and 18 (14a0ae5). Left as it is: without the couple's names, "Manda solo il messaggio" writes a plain "Condiviso" when the phone does not say how the share ended (it changes nothing for the guest). No more `src/` changes before the PR unless the complete run finds a defect.

## Release 4 ready — 2026-12-23
- Complete run on the final code: pgTAP 6050, integration and acceptance 2391, e2e 830 (0 failed), 108/108 with software rendering on the sending screens. Security approved, code approved (4 rounds). PR next; the merge needs the user's own yes.
- PR 41 opened (one clean commit on main). Closing records of the feature go on the local branch `chore/close-FEAT-2026-026`.

## Release 4 live, feature closed — 2026-12-23
- PR 41 green at the first run on 264e849. User's yes: "Si". Merged (squash b60cce3), deploy dpl_2fvhUKSkYpxzaS5nSiDrqkiigztt, migration 20261225100000 applied. Checks: `/accesso` 200, protected pages 307, fake link 404, `/api/inviti/email` 401 without a session, no function for `anon` or `service_role`, nothing readable on `private.invite_email_slots`, no email sent yet, Gmail on, no runtime errors.
- R-19 done, ADR-0013 accepted. These records are on the local branch `chore/close-FEAT-2026-026`: the next feature brings them to main.

## Seguito — 2026-12-26: "Chi viene per primo" anche dentro l'app
- Segnalato dallo sviluppatore: scelto "B e A" negli inviti, il menu mostrava ancora "A & B". Era la regola scritta (dentro l'app non cambiava nulla); ora i nomi in cima al menu e nella Home seguono la scelta, e il menu si aggiorna appena viene salvata.
- Chi non può leggere gli invitati non legge la scelta (RLS) e vede l'ordine di partenza. Nessuna migrazione.
