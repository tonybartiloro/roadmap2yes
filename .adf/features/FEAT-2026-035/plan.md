# FEAT-2026-035 — Foto e video degli ospiti: implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (approved 2026-12-25) | design.md | L, three releases | draft |

Tasks are for **release 1** (R1: AC1-AC9, AC13 for Drive and Backblaze). R2 and R3 are outlines. R1 is built and tested against a stand-in and published **switched off**: the real trial is the connection check inside the app (log.md, 2026-12-25).

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| New services | Google Drive and Backblaze, connected by the couple from the app, each optional. None is needed to publish | € 0. Google 15 GB shared with Gmail; Backblaze 10 GB, no card at sign-up. The app stops 1 GB and 0.5 GB before the end: our count, not a guarantee of theirs | yes: "Scollega", files stay there |
| Not proven yet | Nobody has tried the real services. Sending from the browser to Drive is **not documented by Google**. The app tries it when you connect and, if it does not work, passes the files through our server | Through our server at most **5 GB in 30 days** (about 1,000 photos of 5 MB), then the next service. With Drive alone the uploads would stop there: connect Backblaze too | the check can be repeated |
| Traffic on Vercel | Previews, originals read from Drive and that second way use the 10 GB a month of the free plan. Beyond it Vercel **can pause the whole app** | The app counts its own bytes and stops at 8 GB in 30 days | — |
| New dependencies | none. The QR code is made by a small encoder kept in the repository | about 300 lines to maintain | yes |
| Data model and migrations | Six new tables and their functions. No existing table, row or function is changed | Production migrates by itself at the merge. **Order matters:** see Release plan | code goes back at any time; the tables stay, unused |
| Personal data and security | For the first time anonymous people write into the app: pictures of people, children too, typed names. Two new places can use the database's secret key. The service keys are stored encrypted | Security review before the merge. No antivirus on free plans. A leaked QR lets strangers fill the space until you press "Ferma" or "Cambia il codice" | — |
| Impact on the rest | A tab in Invitati, a page in Opzioni, a card in Home, one more daily job. The answers page is not touched in R1 | with nothing connected the app works as today | yes |
| Irreversible operations | Deleting a photo erases it from the service, not into its bin. "Cambia il codice" kills printed cards. Google's "Personal mode" cannot be undone | each one asks first | no, by design |

## Current state
- **Public pages:** token derived from `RSVP_LINK_SECRET`, only its hash stored, RPCs for `service_role` alone, closed keys (ADR-0003; `src/features/rsvp/public-rpc.ts`). The proxy gates `/rsvp/{token}` (`src/proxy.ts:48,226-270`), sets `no-store` on all it sees (`:78`) and skips image extensions (`:278`).
- **Service secret:** `src/lib/email/secret-box.ts:34,58` (label and associated data), RPCs in `20261222200000_email_service.sql`, access code and test before saving (`src/features/email-service/run.ts`). Eight scopes import `admin.ts` (`eslint.config.mjs:105-116`).
- **CSP** is one for every path, `connect-src` fixed at build (`next.config.ts:23-41`). A later rule with the same key wins (Next docs, `headers.md:47`). It belongs to the **document**: a client-side navigation keeps the one of the first page.
- **Dates:** chosen date + 30 days, Rome, in `private.rsvp_expires_on` (`20261203100000_rsvp.sql:185`).
- **Tests without services:** a preload diverts Gmail and Resend to a local stub, production code unaware (`e2e/support/mail-divert.cjs`, `playwright.config.ts:233-257`).
- **Migrations:** `migrate.yml:60,66` runs `supabase db push` without `--include-all`.

## Solution
The server decides everything (who, limits, which service), the browser sends the bytes, the server then asks the service what really arrived. One interface hides the services; Drive has two ways of sending behind it.

### Data: `20261231100000_guest_photos.sql`, `20261231200000_guest_photos_public.sql`
Additive. Area `guests`, no new permission. RLS on all; every grant explicit; `anon` and `service_role` get **no table grant** (RPC only, as `sent_invites`).

| Table | Content |
|---|---|
| `photo_settings` | one row per wedding, absent = off: `enabled`, `stopped`, `allow_videos`, `max_photo_mb` 15 (1-50), `max_video_mb` 100 (1-500), `max_guest_mb` 200 (10-5000), `max_total_mb` null = all; `qr_id`+`qr_hash`, `trial_id`+`trial_hash`+`trial_until`; for R2 `review_first` false, `guests_until` null; version and audit columns |
| `photo_services` | `kind` (`drive`,`b2`,`r2`), `state` (`on`, `paused` = "Non usarlo più", `off` = "Scollega"), `account_key` (hash of account **and** project or bucket), `config` jsonb without secrets (folder, bucket, endpoint), `secret_box`, `pending_box`+`pending_at` (1 hour), `upload_way` (`direct`,`relay`), `checked_at`, `check_code`, `space_limit/used/checked_at`, `failed_code/at`, version. Unique `(wedding_id, kind, account_key)`; one per kind not `off` |
| `photo_uploaders` | `guest_id` (FK, `on delete set null`; used from R2) **or** `device_hash`, `name` 2-40, `trial`, `notice_at`, `blocked_at`, `ip_key` (keyed digest, emptied after a day). Unique `(wedding_id, device_hash, trial)` |
| `photos` | uploader, service, `state` (`uploading`, `ready`, `hidden`, `reported`, `deleting`), `trial`, `kind`, `mime`, `declared_bytes`, `real_bytes`, `fingerprint`, `remote_ref`, `remote_version`, `upload_ref`, `upload_way`, `seen_at`, `finished_at`, `seq`, `last_error`; **for R2 and R3 already filled by R1:** two previews (ref, version, bytes), `width`, `height`, `duration_ms`, `codec` |
| `photo_events` | who, what, how many: for Novità (BR21), never names. Own table: `account_events` has no number and a closed list of kinds |
| `private.photo_trash`, `private.photo_traffic` | remote objects left to remove (service, ref, version, upload); bytes per day and purpose |

- Not granted to `authenticated`: hashes, `account_key`, both boxes, `upload_ref`, `ip_key`, `device_hash`. Audit on settings and services without those columns; **no audit** on `photos` and `photo_uploaders` (volume and names).
- 1 MB = 1,000,000 bytes, as phones say.
- **Window:** `private.photo_window(wedding)` = `rsvp_expires_on − 31` to `rsvp_expires_on`, Rome days; null without a date. A trial ignores it.
- **Space:** guest = `ready`/`hidden`/`reported` + reservations; service = the same + `deleting` + previews. A reservation counts while the phone shows up (`seen_at` within 2 hours) and never after 24: stricter than BR11, so files announced and never sent do not lock the space. Resuming reserves again.

**RPCs of the couple** (`authenticated`, `guests/write` checked inside; a failure rolls back): `photo_settings_save(version, fields)`, `photo_qr_set(old_id, id, hash)`, `photo_trial_set(id, hash)`, `photo_service_pause/disconnect(kind, version)`, `photos_delete(ids)`, `photos_delete_all(trial_only)`, `photo_uploader_rename(id, name)`, `photo_uploader_block(id, on)`; with `guests/read` `photo_overview()` (counts and space by service and person). `enabled` is refused with `no_service` when none is usable.

**RPCs of the server** (`service_role`, `p_now` from the server, results rebuilt from closed keys):

| Function | Does |
|---|---|
| `photo_gate`, `photo_page(token_hash, ip_key, device_hash, now)` | theme and block for the proxy; state (`not_open`,`open`,`stopped`,`closed`,`unavailable`), dates, names and style of the couple, limits, "me" with own files and space left (the lower of guest and total, DES-3). Unknown address = `{ok:false}` |
| `photo_identify(…, name, notice, ip_key)` | creates or renames the device's uploader. At most 300 new devices an hour per IP and 2,000 per wedding |
| `photo_upload_start(…, file)` | under the lock `photos:<wedding>`: window, switch, stop, block, kind, 300 files, sizes, guest, total, room; same fingerprint → `duplicate` or `resume`; picks the first service `on`, not failed, with room, by `private.photo_service_order()` (Drive, R2, B2: one place); writes the row |
| `photo_upload_opened`, `_read`, `_seen`, `_moved(id, error)`, `_finished(id, bytes, mime, version, …)`, `_previews` | the life of one upload. `_moved`: old object to the trash, next service, or `none_left`. `_finished` refuses a size other than the declared one; repeated = same answer |
| `photo_delete_own`, `photo_file_read(id)`, `photo_deleted(ids)` | own file only; what the media routes need; removes the rows once the service confirms |
| `photo_service_read/save/report/space`, `photo_traffic_take(purpose, bytes)` | as the email service: actor checked again, box only when asked. `take` answers false over the budget |
| `photo_sweep(limit)` | deletions to retry, abandoned uploads, trash, expired pending boxes and IP keys |

"via" is a parameter (`qr`) of every public function: R2 adds `link` without changing signatures. Invalid addresses use `private.rsvp_hit_ip` with a key of their own context: a working address is never blocked by IP (BR3).

### Addresses and secrets
- QR `/foto/{token}` and trial (72 h) at the same path: `HMAC(RSVP_LINK_SECRET, "r2y-foto:v1:" | "r2y-foto-prova:v1:" + id)`. Device: cookie `r2y-foto`, 32 random bytes, httpOnly, Lax, `Path=/foto`, one year, hash in the database.
- **Tickets**, signed with an HKDF key of its own label, no session needed: see a preview, open an original (12 h), send a piece or a preview of one file (24 h).
- `secret-box.ts`: the service name chooses the label; `gmail` and `resend` keep theirs, with a fixed vector proving that boxes already saved still open. Storage has `r2y-photo-storage:v1`. Every box holds JSON under 1,000 bytes.
- Two new scopes of `admin.ts`: `src/features/photos/public-rpc.ts`, `src/features/photos/service-store.ts`.

### Endpoints: `/foto/dati/*`, outside the proxy
A proxied request with a body counts twice in the function traffic (Vercel, `manage-cdn-usage`, Middleware) and gets `no-store`. The matcher leaves out `foto/dati/`; each route checks ticket or device, `Origin`, sets its own headers.

| Route | Use |
|---|---|
| `POST carico` | JSON, `op`: `identify`, `start`, `next`, `finish`, `cancel`, `delete` |
| `PUT pezzo/{ticket}` | relay to Drive: one piece ≤ 4 MiB with its offset (body limit 4.5 MB) |
| `PUT anteprima/{ticket}/{s\|m}` | JPEG ≤ 600 KB; refused if it carries metadata (place, BR10) |
| `GET m/{ticket}.jpg` | preview, `private` cache |
| `GET o/{ticket}` | original: Backblaze → 302 to a 1-hour signed address; Drive → streamed with `Range`, within the budget; over it 429 and "Apri in Google Drive" |

### Storage interface (`src/lib/storage/`, server only, `fetch` injected)
```ts
type Way = "direct" | "relay";
type Send = { from: number; to: number; url: string; headers: Record<string, string> };
interface Storage {
  open(f: { name; mime; bytes; origin }): Promise<{ ref; uploadRef }>;
  next(u): Promise<{ sends: Send[]; parallel: number; received: number }>;
  finish(u): Promise<{ bytes; version? }>;   abort(u): Promise<void>;
  put(name, mime, data): Promise<{ ref; version? }>;   read(ref, range?): Promise<Response>;
  viewUrl(ref, o): Promise<string | null>;   // null: no signed address (Drive)
  remove(ref, version?): Promise<"done" | "gone">;   space(): Promise<{ limit; used }>;
}
```
- **`next` is asked at the start and after any error:** resume, both ways and all services are the same loop for the page.
- **S3 (B2 now, R2 later):** SigV4 with `node:crypto`; 5 MiB parts, each address signs its exact length; real parts from `ListParts`; delete by version. B2 set-up with the master key, used once: private EU bucket, CORS for our address, rule for unfinished files, a key for that bucket only.
- **Drive:** id reserved first, resumable session opened with our `Origin`, 5 MiB (direct) or 4 MiB (relay) in sequence, both multiples of 256 KiB; the server asks the session for the bytes received; `files.delete`. Access token in memory only. `Location` must be on `www.googleapis.com`, else relay.
- **Per file too:** if direct sending fails while our server answers and the session has 0 bytes, that file goes by relay. Three such files in a day mark the service "Da ricontrollare".

**What is assumed about Drive, and what happens if it is false**

| # | Assumption | If false |
|---|---|---|
| A1 | the browser may `PUT` to a session opened with our `Origin` | relay |
| A2 | the browser may read 308 and `Range` | nothing: our server asks |
| A3 | server-side status works on a session used by a browser | service refused, code shown |
| A4 | `about.get`, `generateIds`, `files.delete` work with `drive.file` | code shown |
| A5 | a Personal mode consent lasts over 7 days | Home: "Ricollega Google Drive" |

### Connecting, and the check that is the real trial
Page `/altro/foto-ospiti`, guide `/altro/foto-ospiti/{drive|backblaze}`, return address `{site}/altro/foto-ospiti/google`, shown with "Copia". The callback uses state and PKCE in a sealed 10-minute cookie. Credentials wait in `pending_box`: what worked stays in use until the new one passes.

**`/altro/foto-ospiti/prova`** is always a **full page load** (own CSP) and shows one line per step: (1) consent or keys, (2) API on, (3) folder or bucket, (4) space, (5) the browser sends 5 MiB + 64 KiB in two parts, asking in between what arrived, (6) read back, same hash, (7) deleted and really gone.
- Drive fails at 5 → same file by relay. It passes: connected, "Le foto passeranno dal nostro spazio: al massimo 5 GB in 30 giorni. Collegate anche Backblaze." With "Riprova l'invio diretto".
- A CSP violation is ours, never the service's: code `CSP`, the page reloads once.
- Backblaze fails at 5 → not usable (its parts are too big for the relay).

**Codes:** `{D|B}{step}-{HTTP status or word}`, e.g. `D2-API-SPENTA`, `D5-CORS`, `B1-401`. Words come from a closed list, never from the service's text. Page: what happened, what to do, "Codice D2-API-SPENTA", "Copia". Same code in the log and in `check_code`.

**Guide** (page and `docs/functional`): button names in English as on the sites, drawn pictures (no screenshots of real accounts).
- *Google, from a computer:* say first that only the account creating the project can connect and that the choice cannot be undone → `console.cloud.google.com/auth/overview/personal` → project "personal-mode-app" → "Web application" → paste our address in the authorized redirect URI → accept, "Continue" → "OAuth client created": copy Client ID and Client secret, **shown once** → API Library → "Google Drive API" → "Enable" → back here, paste both, "Collega con Google".
- *Backblaze:* at sign-up choose **EU Central**, never changeable; "No credit card required" → "Application Keys" → "Generate New Master Application Key" (shown once) → paste keyID and applicationKey, used once and not kept.

### Guest page and upload engine
- `/foto/{token}` renders `photo_page`. Refusal texts (BR13) come from one domain function, used before sending and by the server.
- **BR9 already says in R1 that the other guests will see the files:** who uploads now must have been told when R2 opens the gallery.
- **Engine** (`upload-engine.ts`, no React): 2 files at a time, `XMLHttpRequest`; previews first; waits on `offline`, retries 1-60 s; Wake Lock. Fingerprint = SHA-256 of size + first and last MB. List of unfinished ones (name, size) in `localStorage`, no file kept.
- **Previews** in the phone: 400 and 1600 px JPEG from a canvas, first frame for videos. If impossible: no preview, never an error (BR15).
- Type from the first 4 KB **read back from the service** (JPEG, PNG, WebP, GIF, HEIC/AVIF, MP4/MOV); anything else is deleted.
- **CSP** for `/foto/:path*` and the `prova` page only: `connect-src` + `https://www.googleapis.com https://*.backblazeb2.com`, `media-src 'self' blob:`.

### Couple's pages
- **`/invitati/foto`, a route of its own** (the design's `?vista=foto` redirects): it does not load the guests list and leaves `GuestsScreen` to R-23. The tab is a link in the same strip.
- Grid by pages of 60, filters on the server, `SideColumn` / `Sheet`, selection. **Originals open in a new tab** through `o/{ticket}`: the page's CSP stays as it is and phones use their own player.
- Deleting: RPC → `deleting` → removed from the service in batches with progress; the rest is "Da eliminare" for the daily job.
- `/api/cron/foto`, its own daily cron (100 allowed on Hobby): sweep, Drive token kept alive, space. Apart from the email job, so neither can stop the other.
- QR image: `src/lib/qr/` (byte mode, level Q), canvas → PNG.
- Database behind the code: every read answers "off"; tab, card and page hide themselves, `/foto/…` is the neutral 404.

## How guests will watch the videos on Drive (R2)
Evidence: Vercel counts as function traffic only what passes **between CDN and function**; a cached answer does not run the function (`manage-cdn-usage`). Cacheable: `GET` without `Authorization`, status 200, ≤ 10 MB (`caching/cdn-cache`): not a whole video, not a 206. The CDN has 100 GB a month.

**Chosen:** the video in **4 MiB pieces**, each with its own signed address, the same for everybody, kept 6 hours by the CDN. The page joins them ("Preparo il video…") and plays. One 100 MB video seen by 100 guests costs about 100 MB of function traffic per CDN region instead of 10 GB, and 10 GB of the CDN's 100.
- **Budgets** in 30 days: 8 GB from the functions (counted exactly, the route runs only on a miss), 60 GB watched (counted when a video is opened). Over them: still picture and AC10's text.
- **R3 addition:** with Cloudflare connected, a video of Drive is copied there the first time it is watched, then played from there for free. The original stays on Drive: the order does not change.
- **To prove in R2:** playing joined pieces on a real iPhone; hits on the live CDN. If it fails, the still picture remains.
- **Discarded:** a light copy made by the phone (sending twice, the page open for as long as the video lasts, not proven on iPhone); Drive files public by link (no expiry). Vercel forbids "media hosting for hot-linking": addresses expire and only our pages use them.

R1 already stores what this needs: exact size, type, codec, duration, still picture, traffic counters.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Drive only after the trial | less code | the developer connects alone, with the feature live | his decision of 2026-12-25 |
| Everything through our server | one way, no CORS | 10 GB a month for the whole app | one evening uses it up |
| Official SDKs (`googleapis`, `@aws-sdk`) | less code of ours | two heavy packages for about ten calls | dependencies to avoid |
| Supabase Storage for previews | simple | shares 5 GB of traffic with the database | feasibility.md §4 |
| `qrcode` packages | ready | a dependency in the browser for one image | small encoder, checked against known codes |
| Sweep inside the existing daily job | no second cron | a slow service could stop the emails | isolation |

## Impacts
Contracts: none changed. Shared files, small edits: `proxy.ts` (gate and matcher), `guards.ts` (one prefix), `next.config.ts`, `eslint.config.mjs`, `secret-box.ts`, `altro/groups.ts` (one row), `GuestsScreen.tsx` (one tab), `HomeScreen.tsx` and `slots.tsx` (one slot; R-21 is there too), `home/data.ts` and `domain/news` (one source), `vercel.json`. No new environment variable. Logs: our codes only, never address, token, name, key or service text.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Direct sending to Drive does not work | medium | medium | relay in R1; Backblaze recommended |
| The real services differ from the stand-in | medium | high | check with codes; feature off; codes table for a fix from a screenshot |
| An iPhone behaves differently (screen locked, re-export, same file twice) | medium | medium | "Fai una prova" on a real phone, checklist below; words of AC4-AC5 are already prudent |
| The app is paused for too much traffic | low | high | counters taken **before** sending bytes; proxy out of the way |
| A guest reaches or deletes the file of another | low | high | device checked in SQL on every call, tickets for one file; pgTAP and security review |
| Space locked by a joker | medium | medium | 2-hour reservations, ceilings, "Blocca", "Ferma", "Cambia il codice" |
| Backblaze's own daily caps without a card | medium | medium | its refusal = service not available for now, next one, notice |
| Reconnecting Drive with a **new Google project** does not see the old files (`drive.file` is per project) | medium | medium | recognised by `account_key`; the page says to use the same project |

## Steps
| Step | Tasks | What can be seen at the end |
|---|---|---|
| S1 foundations | T1, T2, T3 in parallel | nothing on screen; database, storage and rules tests green |
| S2 it works | T4, T5, T6 in parallel | with the stand-in: connect, open the QR, send photos |
| S3 the couple's side | T7, T8, T9 in parallel | photos page, Home, Novità, daily job |
| S4 checks | T10, T11, security review | complete run, Guida, release |

## Tasks
`ph/` = `src/features/photos/`. Every task brings its tests and the design states of its part. A developer needing a shared type asks the owner of the file.

| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Both migrations, pgTAP, oracles, generated types | developer A | the two migrations; `supabase/tests/{guest_photos,guest_photos_public}.test.sql`, `{core_schema,qa_catalog_matrix,qa_cross_wedding}.test.sql`; `tests/acceptance/{support/matrix,rls-api.test}.ts`; `src/lib/supabase/database.types.ts`; `tests/unit/service-role-grants.test.ts` | — | AC2, AC5-AC9, AC13, BR1-BR6, BR11, BR14, BR19 |
| T2 | Storage: S3, B2 set-up, Drive both ways, OAuth, codes; secret box; stand-in as a Node server used by Vitest and Playwright, able to misbehave (CORS off, 401, 403 with reason, full, slow, dies halfway, wrong size). Start from `scratchpad/prova-storage/{sigv4,s3,drive,fake}.mjs` | developer B | `src/lib/storage/**`, `src/lib/email/secret-box.ts` and test, `tests/support/storage-stand-in/**`, `tests/unit/email-service-scope.test.ts` | — | AC1, AC5, AC13 |
| T3 | Pure rules: page state, limits and refusal texts, "Anna (2)", file names, type from bytes, JPEG check; QR encoder | developer C | `src/domain/photos/**`, `src/lib/qr/**` | — | AC2-AC4, AC6, BR5, BR13 |
| T4 | Server edge: `public-rpc.ts`, `service-store.ts`, tokens, tickets, device, traffic, upload and delete service, `/foto/dati/*`; proxy, guards, CSP, lint. **First hour:** `ph/contract.ts`, the JSON of `carico`, for T5 and T6 | developer A | `ph/{contract,public-rpc,service-store,tokens,tickets,device,traffic,uploads,removal}.ts`, `src/app/(public)/foto/dati/**`, `src/proxy.ts`, `src/features/auth/guards.ts`, `next.config.ts`, `eslint.config.mjs`, `tests/lint-fixtures/**` | T1, T2 | AC3-AC6, AC8, AC9, AC13, BR10, BR12, BR16 |
| T5 | Guest page: cover, name, information, pick, engine, previews, own files, all page states, trial band | developer C | `ph/public/**`, `src/app/(public)/foto/[token]/**` | T3, contract of T4 | AC2-AC6, AC8, AC9, BR9, BR13, BR15 |
| T6 | Options: page, limits, stop, QR and trial, "Elimina tutto"; services with state, pause, disconnect; both guides; callback; check page | developer B | `ph/settings/**`, `src/app/(app)/altro/foto-ospiti/**`, `src/app/(app)/altro/groups.ts` | T2, contract of T4 | AC1, AC2, AC6, AC8, AC13, BR1, BR4, BR18-BR20 |
| T7 | Photos page: state and QR cards, filters, grid, column and sheet, selection, delete with progress, rename, block, first visit, read only | developer A | `ph/couple/**`, `src/app/(app)/invitati/foto/**`, `src/app/(app)/invitati/page.tsx`, `src/features/guests/GuestsScreen.tsx` (the tab) | T4 | AC2, AC7-AC9, BR5, BR12, BR20 |
| T8 | Home: card, service and space notices, suggestion from 30 days before the year; Novità | developer C | `ph/home/**`, `src/features/home/{HomeScreen,slots}.tsx`, `src/features/home/data.ts`, `src/domain/news/**` | T4 | BR12, BR17, BR21 |
| T9 | Daily job and its cron | developer B | `ph/jobs/**`, `src/app/api/cron/foto/route.ts`, `vercel.json` | T4 | AC7, BR11, AC13 |
| T10 | e2e project `foto`: own server, preload that diverts Google and Backblaze to the stand-in, `page.route` for the browser's calls; CI list; headers | qa-engineer | `e2e/foto*.spec.ts`, `e2e/support/photo-divert*`, `playwright.config.ts`, `.github/workflows/ci.yml`, `tests/acceptance/headers.test.ts`, `e2e/{a11y,degraded}.spec.ts` | T5-T9 | all |
| T11 | Documentation | technical-writer | `docs/**` except ADR-0017 | T6, T7 | AC1, AC4, BR5, BR17 |

If time is short, cut from the end: T8's one-year suggestion, then renaming. Never: limits, deletion, the check, the job.

### Release 2 outline (AC10-AC12)
1. Migration: `photo_reports`, "via link" inside the functions (the person among those who said yes; same device cookie), the guests' list by pages.
2. Gallery and viewer: previews from a **shared cache of one hour**, addresses the same for all, renewed every hour; no purge, no dependency (ADR-0017). Backblaze videos by signed address (`media-src`), Drive videos in pieces.
3. "Chiedi di toglierla", "Nascondi", "Mostra", "Prima le guardiamo noi", notice in Home.
4. Card in the personal page as its own component, one line in `GuestPageView` (R-22 is there), opening `/rsvp/{token}/foto` with a plain link; the proxy gate extended. Count in "Elimina definitivamente" (BR8).

### Release 3 outline (AC14, AC15, Cloudflare)
1. R2 = the S3 connector with another endpoint and a guide (payment method said first, CORS pasted by hand); viewing copy of Drive's videos.
2. "Scarica tutto": folder in Chrome and Edge; elsewhere 500 MB zip parts by a small writer of ours, no compression, no dependency; CSV of what is missing. Files of Drive with a one-hour token given only to who can write.
3. Card to print: a print page with `cardTones` and the same encoder.

## Test plan
Everything runs against the stand-in: it proves our code, **not the services**. That is the check's job.

| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
| pgTAP | both files and the oracles | each function as anon, other wedding, read, write, wrong actor; hidden columns; closed keys; neutral answer. Window at both edges and without a date, trial out of it, 72 h. Limits: exactly at, one byte over, lowered while sending, 300 files, total and room; `resume`, `duplicate`, blocked; reservation after 2 and 24 h; order of the services, paused, failed, full, `none_left`. `finished` twice, wrong size. Another device: nothing read, resumed or deleted. No name in audit, events or logs. Old QR dead, files found again with the new one | AC2, AC5-AC9, AC13, BR1-BR6, BR11, BR14, BR19 | developer A |
| Unit | storage | SigV4 on AWS's published examples; two parts, interrupted, resumed; both ways; Google's reasons → our codes; no secret in any error; old email boxes still open | AC1, AC5, AC13 | developer B |
| Unit | rules, QR | refusal texts at the limits, space left = lower of two; "Anna (2)"; types from real headers, HTML and SVG refused; JPEG with place refused; QR equal to published examples, all sizes used | AC3, AC4, AC6, BR5, BR10, BR13 | developer C |
| Integration | uploads on database + stand-in | two files racing for the last MB; service dying halfway → next one, nothing left behind; relay over budget; false type deleted; declared small, sent big; delete with service down → job; ticket altered, expired, of another file; `Origin` missing | AC4-AC7, AC9, AC13, BR12 | developer A |
| Integration | connection | access code; state and PKCE wrong; master key never stored; each failing step and its code; a failed new connection leaves the old one; same account finds its files | AC1, AC13 | developer B |
| Component | engine, pages | offline and back; one refused among many; closed and picked again; states of design.md; `aria-live`; read only; conflict | AC2-AC9 | developers |
| E2E `foto`, phone | 3 tests | (1) QR → name → three files, one too big, network cut halfway → own list → delete. (2) trial band; stopped, closed, old code. (3) direct refused → relay | AC2-AC6, AC8, AC9, AC13 | qa-engineer |
| E2E `foto`, computer | 2 tests | (1) connect both, code of a failure, switch on, QR image. (2) couple: filter, select, delete, block; 320/1024/1440, dark, axe | AC1, AC2, AC7, AC9, AC13 | qa-engineer |
| E2E old schema, headers | 1 + rows | nothing visible without the tables; CSP wider **only** on the two paths; `no-store` on `carico` | NFR | qa-engineer |

QR readability: one scan with a real phone, by the developer. Single files while developing; the complete e2e once, at the end.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional | `docs/functional/foto-degli-ospiti.md` (new, in the index) | both guides, the check and its codes in plain words, QR, trial, limits, relay, deleting, names, iPhone conversions, files touched in the service, "the text is not legal advice" |
| Functional | `invitati.md`, `opzioni.md`, `home-e-novita.md` | tab, page, card |
| Technical | `modello-dati.md`, `sicurezza.md`, `architettura.md`, `email-e-job.md` | tables, functions, scopes, tickets, residues, second cron, **table of the codes with cause and fix** |
| Technical | `sviluppo-locale-e-test.md`, `ambienti-e-rilascio.md` | stand-in, project `foto`, checklist |
| ADR | `docs/adr/0017-archivio-esterno-foto-degli-ospiti.md` | draft written. The coordinator corrects `.adf/project.md` ("nessun object storage esterno") |

## Release plan
- Path: PR (`e2e-full`) → CI → security review closed → squash merge. **Merge deploys production: yes**, migrations by `migrate.yml` at the same time. For about a minute the code is ahead of the database: everything stays hidden.
- **Order of tonight's merges: this one last.** `db push` without `--include-all` refuses a migration older than the last one applied. If R-21, R-22 or R-23 (20261228-20261230) come after, they need a new prefix above 20261231. R2 and R3 of this feature: 20270101 and later.
- Flag: `photo_settings.enabled`, off without a connected service.
- After the merge, read only: `migrate` green; app as before; "Foto degli ospiti" in Opzioni says "Nessuno spazio collegato"; `/foto/xxx` is the neutral 404; next morning both crons ran.
- **Developer, from a computer:** (1) Backblaze, about 10 minutes, then Google Drive; send us a screenshot if a code appears. (2) "Fai una prova", open it on an iPhone **and** an Android phone: a photo and a video of about 100 MB; lock the screen; airplane mode and back; close, reopen, pick the same video. (3) See them in Foto, download the video, "Elimina le prove". (4) After 8 days Drive must still be connected.
- Rollback: Vercel Instant Rollback, code only; or the switch. Files stay in the services.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| D1 | One order for photos and videos; how Drive's videos are watched is above | developer, architect | 2026-12-25 |
| D2 | Publish without accounts; the check in the app is the trial; both ways for Drive | developer, coordinator | 2026-12-25 |
| P1 | Reservations end after 2 hours of silence, not a day | architect | 2026-12-25 |
| P2 | `/invitati/foto` as its own route; originals open in a new tab in R1 | architect | 2026-12-25 |
| P3 | Relay at most 5 GB, everything 8 GB, in 30 rolling days | architect | 2026-12-25 |
| P4 | No dependency for QR (and for zip in R3) | architect | 2026-12-25 |
| S1 | Security round (replaces P1 where nothing arrived): 15 min without a byte, else 2 h; caps per phone and IP; guests' traffic at most 6 of the 8 GB; previews 3 tries, relay 2x the file + 8 MB (numbers in reviews/security-1.md) | coordinator, developer | 2026-12-25 |
| S2 | Drive's session cancel is proven by the check and stored (`config.cancel`), not assumed; another account is refused while files are in the current one | coordinator | 2026-12-25 |
| S3 | Security round 2: counters only for identified phones, 1 day, one row per hour and kind (no table-wide cap); no limit per IP for a phone with a file arrived; `next` 600 a day; a silent service is retried after 10 minutes; `alive` every 5 minutes while sending | coordinator, developer | 2026-12-26 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|

## Outcome
