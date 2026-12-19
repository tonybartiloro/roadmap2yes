# FEAT-2026-016 — F2 test plan challenge (QA)

Scope: plan.md (Test plan, Tasks, Steps) against brief.md AC1-AC14, BR1-BR10, D1-D11 and ADR-0008. Every AC has at least one mapped test; the plan is proportionate overall. Objections below.

Verdict: 0 blocking-by-design flaws in coverage, 2 blocking (test cannot be run as written), 4 should, 3 note.

## Blocking

### QA-1 — blocking — "ripetuto 20 volte" hits the 20-actions-per-link limiter (D10)
Plan row Acceptance `gift-reservations.test.ts`: races repeated 20 times, with several `rsvp_gift_choose` per iteration on the same link. `rsvp_hit_gifts` allows 20 actions / 15 min per link, so from the ~21st call everything returns `blocked` and the race is silently not exercised (or the test goes red on the wrong thing). Evidence: plan section 2 step 3, D10; `tests/acceptance/rsvp.concurrency.test.ts` handles this by counting hits.
Proposal: each iteration creates fresh data (wedding fixtures, fresh links, fresh recipients), or passes `p_now` spaced 16 min apart; assert on the outcome set per iteration (`{reserved, taken}` exactly one each), not only "no error". Say so in the plan so T8 owns it.

### QA-2 — blocking — `rsvp_page` exact-key assertions break and the `gifts` key shape is undefined
`supabase/tests/rsvp_public.test.sql` asserts the exact top-level key set at lines 95, 107, 324, 409 (`couple,date,deadline,location,ok,people,theme_id`); the plan says only "chiavi invariate salvo `gifts`". Not stated: is `gifts` always present with value `null` (jsonb_build_object keeps null keys) or omitted when off? The two choices give different key sets for off/empty and AC12 says "nulla quando spenta". The neutral answer must stay exactly `{"ok": false}` (lines 150-156).
Proposal: fix in the plan: key always present, `null` when off/empty/no live items (matches `RsvpPageData.gifts: PublicGifts | null`); developer updates the 4 assertions (T1 already owns the file), QA adds the independent check in `qa_gift_reservations_security`: neutral answer byte-identical, no `gifts` key on `{ok:false}`, same key set for off and for empty list.

## Should

### QA-3 — should — the independent matrix is also assigned to the developer
`qa_catalog_matrix.test.sql` is declared the ORACLE (header lines 4-10: QA writes `qa_tables`/`qa_functions` and `tests/acceptance/support/matrix.ts`). T1 gives it, plus `matrix.ts`, to the developer; T8 only adds a new file. A developer-written oracle for their own tables defeats the independence.
Proposal: the rows for `gift_settings`, `gift_reservations` and the 5 functions (`rsvp_gift_choose` 'service', others 'user') are written by QA after T1 from the brief/ADR (not from the migration): columns insertable/updatable = none, no DELETE, `sel_hidden`, tenancy. Move `qa_catalog_matrix.test.sql` and `matrix.ts` from T1 to T8 (QA), with T1 only touching the non-oracle files. A catalog test failing on the unregistered objects between T1 and T8 is expected: the developer's S1 run excludes it, or QA registers at S1.

### QA-4 — should — hydration race for the new e2e: the existing `hydrated()` helper is not applicable
`rsvp.public.spec.ts:113` waits for the "Solo se vieni" text to vanish, a signal of the module. The lista decides between JS (state) and no-JS (303) with a hidden `js="1"` set only after hydration (plan section 3). A click before hydration silently takes the 303 path: flaky "works sometimes". Also the plan's two-guest race ("pagina vecchia") needs both pages hydrated.
Proposal: T4 exposes a deterministic marker (e.g. `data-hydrated="true"` on the section, or the `js` input value) and the spec helper waits for it (`expect(locator('input[name=js]')).toHaveValue('1')`); for the no-JS test use a context with `javaScriptEnabled: false` and assert the 303 with `page.waitForURL(/esito=/)`. Add to the plan as a rule of T8 and a requirement of T4.

### QA-5 — should — the sonner toast pattern on `/regali` side
Couple-side Annulla (Togli prenotazione, interruttore spento, eliminazione) is in toasts, several can stack (`regali.mobile.spec.ts:47-49` already scopes by `[data-sonner-toast]` + text). The plan's e2e does "toglie e annulla" then "spegne" in the same test: a stacked "Annulla" is the wrong one. Also 8 s Annulla must be used at once, never waited out (header of `regali.mobile.spec.ts`).
Proposal: reuse the `toast(page, text)` helper in `e2e/support` (extract it there instead of copying, T8 owns `support/*`); one toast per test step, dismiss before the next.

### QA-6 — should — AC12 "nessuna richiesta verso i link inseriti" and AC14 "testo base 18 px" are not mapped
Plan covers headers and "nessuna risorsa di terzi" (acceptance, SSR HTML) but nothing proves the browser never requests the store URL (no prefetch, no favicon fetch, `rel=noopener noreferrer`), and the 18 px / 44 px checks are only "bersagli >= 44 px".
Proposal: in `rsvp.lista.spec.ts` record `page.on('request')` across load and interaction: every request same-origin; assert `computedStyle(fontSize) >= 18px` on a lista row and `a[target=_blank]` has `rel` with `noopener noreferrer`. Cheap, in the existing test, no new test.

## Note

### QA-7 — note — axe in 12 themes is disproportionate for the public page
`a11y.spec.ts:237-243` says `themes.spec.ts` does not reach the public RSVP page, which is covered in default theme and Velluto, light and dark. The public page picks its theme from the wedding (`theme_id`) so 12 themes there is real but heavy; the brief (AC14) and the plan ask for 12.
Proposal: public section: the existing 2 themes x 2 schemes block extended with the lista (every PR), plus the 12 themes once in F4 only if `theme_id` can be varied cheaply by fixture; `/regali` with the new states goes through the existing `themes.spec.ts` matrix once in F4. State "una volta in F4, non a ogni PR" in the plan.

### QA-8 — note — gaps small enough to add to existing cases
- AC1 "spento per tutti, anche i matrimoni esistenti": add a pgTAP case that after the migration a wedding with gifts and no `gift_settings` row gives `gifts: null` and `/regali` reads `visible=false` (riga assente).
- Concurrency "prenotazione ∥ cambio di tipo": the composite FK `(item_id, wedding_id, kind)` and `gift_items_guard_kind` must serialize; the acceptance case should assert both outcomes (kind changed and reservation refused/retained consistently), not just "no deadlock". pgTAP cannot run concurrent sessions; the plan correctly puts it at acceptance level.
- AC7 "contenuto neutro anche su azione partita prima" (link revoked between render and click): one e2e or acceptance case, 200 with neutral content, no 5xx.

### QA-9 — note — the e2e 20-action limit per link
Each e2e test must use its own link (the counter is per link for 15 min and the limit test is pgTAP/acceptance only); keep the flow within ~10 actions per link. Nothing to change in the plan beyond a line in T8.

## Existing suites the plan must extend (checked)
`supabase/tests/rsvp_public.test.sql` (QA-2), `qa_gifts_security.test.sql` (add nothing to the oracle; its write matrix on `gift_items` must stay green with the 2 new guards), `qa_catalog_matrix.test.sql` (QA-3), `e2e/rsvp.public.spec.ts` and `tests/acceptance/old-client.contract.test.ts`/`headers.test.ts` (the latter two have no gift/rsvp_page reference today: new cases are needed, as T8 lists). All plan levels (pgTAP model/limits/keys/guards/undo import, unit, integration, acceptance, e2e) are proportionate; no matrix beyond those named is required.

## Risposte F2
- QA-1 accettata: dati nuovi a ogni giro (destinatari e link nuovi, o limitatore svuotato con l'helper SQL; `p_now` non serve perché `rsvp_hit` usa `now()` del DB), esiti esatti per giro (Test plan, Acceptance).
- QA-2 accettata: `gifts` sempre presente in `{ok:true}`, `null` se spenta/vuota; neutro `{ok:false}` invariato; 4 asserzioni aggiornate in T1, controllo indipendente in T8a (P7).
- QA-3 accettata: `qa_catalog_matrix.test.sql` e `matrix.ts` passano a QA nel nuovo T8a (S1, in parallelo a T1, scritto da brief e ADR); T1 non li tocca più.
- QA-4 accettata: `data-hydrated="true"` e input `js="1"` dopo l'idratazione (Soluzione §3, requisito di T4); regola di attesa in T8b; senza JS `waitForURL(/esito=/)`.
- QA-5 accettata: helper `toast()` estratto in `e2e/support`, un toast per passo (regola in T8b).
- QA-6 accettata: `page.on('request')` solo stesso sito, testo ≥ 18 px, `rel="noopener noreferrer"` nel test e2e esistente.
- QA-7 accettata: axe sulla sezione pubblica nel blocco 2 temi × 2 schemi a ogni PR; 12 temi una volta in F4 (pagina pubblica via `theme_id` della fixture, `/regali` in `themes.spec.ts`).
- QA-8 accettata: matrimonio senza riga in `gift_settings` → `gifts: null` (pgTAP); esiti coerenti per prenotazione ∥ cambio di tipo; link revocato a metà azione → 200 neutro (acceptance).
- QA-9 accettata: un link nuovo per test e ≤ 10 azioni per link (regola in T8b).
