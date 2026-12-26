# FEAT-2026-035 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-25
- Request: {sentence or ticket link}
- Size: {XS|S|M|L} — {reason}
- Team: {roles}

## F0 — 2026-12-25
**Request (developer's words):** "gli ospiti potranno caricare foto e video della giornata? Perché quella è una cosa che vorrei"; "questa è la feature più importante".

**Decided by the developer in chat, 2026-12-25:**
1. Storage chosen inside the app and used for this feature only: Google Drive, Cloudflare R2, Backblaze B2, "facciamoli lavorare insieme" with this priority. None is compulsory, at least one is needed to switch the feature on. Free allowances first (15 + 10 + 10 GB).
2. Guests never see or learn which service is behind: the app uploads through the services' APIs. Shared iCloud albums, Dropbox, OneDrive and MEGA are out.
3. Limits set by the couple: photo 15 MB, video 100 MB, 200 MB per guest (starting values).
4. One public QR code, the same for everybody. A guest who confirmed the presence also gets the feature in their own invitation link, so that the name is certain. From the QR the name is typed.
5. Guests see what the others uploaded, with the name of who uploaded it.
6. The couple can download everything.
7. Proposed by the coordinator and confirmed ("il resto confermo tutto"): original quality; uploads from the day before to 30 days after the wedding; files kept one year and nothing deleted by itself; a button that stops the uploads at any time; photos only or photos and videos; the limit without a personal link counts per phone, plus a total limit; a file too big is refused before uploading, with the space left shown.
8. Work in this session.

**Size:** L (new external services with credentials, public uploads by anonymous guests, personal data and images of people, data model). **Team:** product-owner, architect, designer, developers, qa-engineer, reviewer (plus a security round), technical-writer.

## F1 — 2026-12-25
Developer confirmed the F0 decisions ("il resto confermo tutto e puoi partire qui in questa sessione") and asked for the personal link after the yes, for a certain name.
Written: brief.md (15 AC, 3 releases, P1-P10), feasibility.md, design.md with mock-ups for phone and computer. One round of corrections on the mock-ups by the coordinator ("Scarica tutto" was missing, guest gallery off centre, card text). Waiting for Gate A. Trials S1-S5 before Gate B need accounts opened by the developer.

## Gate A — 2026-12-25
Developer: "Confermo tutto ma tieni l'ordine delle preferenze di caricamento come ti ho detto io". Requirements, designs and P1-P8, P10 approved. **P9 rejected:** one order for photos AND videos: Google Drive, Cloudflare, Backblaze. The architect must find how guests watch the videos kept on Google Drive within the free limits; the order does not change.

## Instruction for the night — 2026-12-25
Developer: "vai avanti tutta la notte senza chiedermi più nulla anche per il resto della roadmap che manca, domattina quando mi sveglio troverò un riepilogo di tutto quello che hai fatto". Gate B of this feature is taken by the coordinator under this instruction, with the critical points listed for the developer in the morning. Not covered: opening accounts, merges to production.

## F2 plan — 2026-12-25
- Developer's words, passed on by the coordinator: "Anche se non ti do gli account tu pubblica comunque tutto tanto poi li collego dall'app". So nothing waits for the trial: the connection check in the app is the trial, and Drive has both ways (direct, or through our server within a budget).
- Architect: `plan.md` and draft ADR-0017. Drive's videos will be watched in 4 MiB pieces kept by the CDN, within budgets, without changing the order. No new dependency.
- To respect: `db push` runs without `--include-all`, so tonight's migrations reach production in the order of their prefix, or it refuses them.
Added by the developer the same night: "Non chiedermi nemmeno per la pubblicazione fai anche quella in autonomia" (Gate C and merges of tonight's roadmap work, on green checks).
Added by the developer: "Anche se non ti do gli account tu pubblica comunque tutto tanto poi li collego dall'app". So no trial before the merge: the connection check inside the app is the real trial, with the fallback for Google Drive built in.

## Gate B — 2026-12-25
Taken by the coordinator under the night's instruction. Plan accepted as written, published last tonight (its migrations have the highest prefix). For the morning: relay limits for Google Drive (5 GB in 30 days), traffic stop at 8 GB, no antivirus, first real trial made by the developer when connecting.

## F3 — T1 and T2 built (2026-12-25)
Coordinator confirms T1's choices: with the feature off the QR page does not exist (guests cannot delete meanwhile); the trial address works even when off or stopped; "Ferma" lets files in flight finish.
The exact signatures of the server functions are in the two migrations; pgTAP pins the key sets.

## F3 — T4 built (2026-12-25)
Accepted: on a refused send the server writes a tiny test file to learn why before moving service; a rate limit moves the file without marking the service; preview traffic counted on upload and on view; with the feature off guests cannot delete.
For later tasks: T9 clears `failed_code` after `openPhotoStorage` + `space()` succeed; T7 repeats `removeBatch` until nothing is left; T11 corrects the comment on the scopes in `lib/supabase/admin.ts` (now 9).

## F3 closed, F4 — 2026-12-26
T1-T11 built. Code review and three security rounds closed (SEC-1..16); QA: `foto` project 11/11 against stand-ins, QA-1..5 fixed. Merged R-21, R-22 and R-23 from their branches; this one is published last and switched off.
Not proven before the developer connects a service: real Google Drive and Backblaze, direct upload to Drive from a phone, real phones.
Release 2 (guests' gallery, personal link) goes on in its own branch, also switched off.

## Uscita 2, chiusura — 2026-12-26
Built in tasks G1-G11, joined with releases of R-21, R-22, R-23 and with release 1. Security review closed in three rounds (`reviews/security-2.md`); QA approved (`reviews/qa-2.md`, 20 of 20 in the `foto` project, run again after the security fixes). Gallery and Drive's videos stay **off**: before switching them on the couple makes the trial with an iPhone, an Android and a computer.
Decisions of the coordinator: an address may spend at most one day's ceiling in 30 days (a venue is one address); "Chi le vede" sits under the QR on computers; the looker's phone gets the device cookie too.
Known and accepted: after "Rimettila" a second request from the same phone is not announced again (QA2-3); a bare "?" adds one cache key (QA2-2).

## Uscite 1 e 2 online — 2026-12-26
Release 1: PR 56, squash `192880d9`. Release 2: PR 57, squash `9df77a06`. Both published switched off under the developer's instruction for the night; production rows identical before and after, photo tables empty, no runtime errors.
Found and fixed on the way: the guests' page and the printed card now follow "Chi viene per primo" of the invitations.

## Uscita 3 costruita — 2026-12-26
Tasks H1-H8: Cloudflare R2, "Scarica tutto", printed card. Security review approved (`reviews/security-3.md`); QA in four rounds (`reviews/qa-3.md`).
Not proven: real Cloudflare, Drive and Backblaze accounts, Drive's direct read from the browser, Safari, paper print.

## Uscita 3 online, chiusura — 2026-12-26
Release 3: PR 58, squash `fa2a38e0`, all checks green, published under the developer's instruction for the night.
Follow-up for the developer: `.adf/project.md` still says that no external object storage is used; the connection trial with an iPhone, an Android phone and a computer comes before switching on.
