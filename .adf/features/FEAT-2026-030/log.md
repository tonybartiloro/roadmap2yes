# FEAT-2026-030 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-24
- Request: the user finds the Inviti tab untidy ("da rifare": wrong text weights, disorder) and wants to send a test of the invitation from there, by email, WhatsApp, Telegram and other chats, as a simulation of what is chosen, without a fake guest.
- Size: M, one page redesigned plus a test send; no migration, no new service or secret.
- Team: designer, architect, developers, reviewer, QA, technical writer.

## F1-F2 design and technique, 2026-12-24
- Designer: mock-ups for phone and computer; architect: encrypted expiring ticket instead of a table or a hidden guest.
- The user saw the six pictures and the limits (link valid 72 hours and not revocable singly, 20 test emails a day, no video through the WhatsApp and Telegram links) and answered "Si". This is gate A and gate B. Production needs its own yes.
- The user chose to build it in the same session ("Continua qui").
- Plan written by the architect (9 tasks, 4 steps). Six small differences from the design confirmed by the coordinator: one text for the two email limits, a browser warning for drafts, three changed sentences or names, the send button kept when only invitations to resend are left.
- Build finished (T1-T7) and documents (T9). Reviews: code-1 (server and security) approved after REV-1..3; code-2 (page and sheet) REV-5, 6, 9 closed, REV-7 fixed in d3fbb46. The coordinator accepts two optional additions to the shared contract: `last`/`onSent` in TestInviteSheetProps, `sentTest`/`setSentTest` in InvitesDraft. Title and tabs of Invitati share one row from 1024 px, as in the approved picture.
