# FEAT-2026-035 — Feasibility (before the plan)

Read on 2026-12-25: code of this worktree, official documentation, WebKit source, browser compatibility data. Nothing was called or uploaded. **[?]** = not proven, goes to the spike (§8). *Assumption* = my number, no source.

**Verdict: feasible on the free plans, with two conditions.** (a) Browser upload to Google Drive is undocumented and must be proven first. (b) Guests cannot watch many videos stored on Drive: videos need Cloudflare R2 or Backblaze B2.

## 0. Objections that touch scope
| # | Fact | Proposal |
|---|---|---|
| ARC-1 | Drive has no signed viewing address: reading needs a token [G1]. Through Vercel, function traffic is 10 GB a month [V1]: one 100 MB video seen by 100 guests uses it all | Order by kind: photos Drive → R2 → B2; **videos R2 → B2 → Drive**. Changes D1: the developer decides. With Drive alone, guests see a still image and the couple watches the video |
| ARC-2 | If the browser cannot send to Drive, the fallback through Vercel uses the same 10 GB a month, in and out [V1] | Then Drive is not a first choice: R2 or B2 becomes release 1 |
| ARC-3 | "Byte by byte" (AC4) holds from what the browser hands over. On iPhone, WebKit may give a "compatible" copy of photos and re-exports videos picked from Photos ("HighestQuality" preset) [W1] | Promise "as the phone gives it to us"; test on a real iPhone, also picking from File |
| ARC-4 | R2 needs a subscription through a checkout, before any key [C1][C2]; purchases need a payment method [C3]. Beyond the free tier it charges. I found no spending cap | Say it before the guide starts; the app stops at its own cap (9.5 GB). "Nothing can start a paid use" is our counter, not a guarantee |
| ARC-5 | `Scarica tutto` in 2 GB parts (AC14) is safe only where the browser writes to a folder: Chrome and Edge on a computer [M1] | Elsewhere zip parts of 500 MB (*assumption*) until tested |
| ARC-6 | ADR-0001 and `.adf/project.md:44` say "nessun object storage esterno" | New ADR-0017 |

## 1. Upload
| | Google Drive | Cloudflare R2 | Backblaze B2 |
|---|---|---|---|
| Mechanism | resumable session made by the server; the address lasts 1 week, chunks multiple of 256 KB [G2] | S3 multipart, one signed PUT per part, up to 7 days [C4] | same, S3-compatible signed URLs [B1] |
| From a browser | **not documented for Drive [?]**. For Cloud Storage, a sister product, Google says to send the client's `Origin` when the session is created, or later responses have no CORS headers [G3] | documented; `ExposeHeaders` for ETag [C5] | documented; rules per S3 operation and exposed headers [B2] |
| Parts | in sequence | ≥ 5 MiB, all equal but the last [C6] | ≥ 5 MB but the last [B3] |
| Resume | ask the session: 308 + `Range` [G2] | `ListParts` [C7] | `ListParts` [B4] |

**Fallback through our server:** Vercel bodies are 4.5 MB (20 MiB beta only on paid plans), 300 s on Hobby [V2]. Usable for Drive only (4 MiB chunks): R2 and B2 parts must be at least 5 MiB. They do not need it, their CORS is documented.

**Recommended: one engine, "numbered 5 MiB parts".** 5 MiB suits all three. The browser knows only `{ partSize, parts: [{ url, headers }] }`; the server hides the differences:
`start(file) → plan` · `status(id) → parts received` · `finish(id) → verified file` · `abort` · `readRange` · `viewUrl` · `remove` · `space`.
- `finish` asks the service itself which parts arrived and how big they are. The browser is never trusted, and ETag does not have to be exposed.
- Always multipart, small photos too: after completion the addresses are dead, nobody can overwrite.
- Drive file id reserved in advance (`generateIds`), so a retry never duplicates [G4].
- `XMLHttpRequest` for progress; signing with `node:crypto`, no dependency.

## 2. Connecting
| | The couple does | Card | The app does |
|---|---|---|---|
| **Drive** | 1. Google Cloud "Personal mode" page: type Web, paste our return address, accept, copy ID and secret [G5]. 2. Enable the Drive API (may be needed by hand [G5]). 3. In the app, "Collega" and consent | none mentioned in the pages read **[?]**; Standard Tier never produces charges [G6] | folder, test file, space (`about.get` [G7]) |
| **R2** | 1. Account + R2 checkout. 2. Private bucket, EU jurisdiction. 3. Paste the CORS text the app prepares [C5]. 4. Token "Object Read & Write" for that bucket. 5. Copy account ID and two keys [C2] | **yes** | test. It cannot set CORS: a bucket token does objects only [C2] |
| **B2** | 1. Account, region **EU Central**, chosen at sign-up and not changeable [B5]. 2. Copy the master key once | "No credit card required" at sign-up [B6]; whether a cap without a card blocks downloads **[?]** | with the master key, used once and never stored: private bucket, CORS, cleanup rule, and a key for that bucket only [B7][B8] |

- **Personal mode** replaces "publish In production": no verification, no 7-day expiry, no warning screen. Only the Google account that created it can consent, and the choice cannot be undone [G5][G8].
- Scope `drive.file`, non-sensitive: only files the app created [G9]. A refresh token dies after 6 months unused or if revoked [G10]: the daily job uses it every day.
- B2 documents disagree on whether a one-bucket key may write CORS (application-keys page yes, S3 keys and capabilities pages no) [B4][B7]: the one-time master key avoids the question.
- Return address is fixed to the production domain: Preview needs its own Google project.

## 3. Weak network and phones
| Topic | Fact | Consequence |
|---|---|---|
| Background | no Background Fetch or Background Sync in Safari and Firefox [M1] | "Tieni aperta questa pagina"; behaviour with locked screen **[?]** |
| Screen on | Wake Lock: Safari iOS 16.4 [M1] | ask for it while sending |
| Page closed | the picked file is lost | pick again; same fingerprint (size + hash of first and last MB) = continue or skip. No copies kept in the browser. Whether iPhone gives the same bytes twice **[?]** |
| HEIC | WebKit keeps the original only if the picker prefers it and `accept` has `image/*` [W1] | `accept="image/*,video/*"` |
| Size | `File.size` is known before sending, after iOS has prepared the file | refusal before sending works; preparing a long video takes time: show it |

## 4. Gallery
- HEIC: Safari only; Chrome, Edge, Firefox and Samsung Internet no. HEVC: Safari and Samsung yes; Chrome, Edge and Firefox depend on the hardware [M2].
- **Previews made in the uploader's browser**: 400 px (~25 KB) and 1600 px (~180 KB, *assumptions*), first frame for videos. Redrawing on a canvas is expected to drop the place of the photo (BR10): verify in tests. They go through our server (small, checked, re-labelled) and are stored **beside the original, on the same service**.
- **Served from our own address**, same for all services: `/foto/m/{signed}.webp`, short shared CDN cache, purge by tag when a file is hidden (tag purge is on all plans [V3]). No service name in the page, no CSP change for images. The cache is needed: a Drive read costs 200 units of 325,000 per minute per user [G6], about 1,600 images a minute for the whole party. It departs from the project rule "no shared cache of user data" (`eslint.config.mjs:118-123`, `src/proxy.ts:78`): goes in the ADR.
- **Videos and originals:** R2 and B2 with a signed GET, 1 hour, direct. Drive for the couple: streamed by our server within a monthly budget, or "Apri in Drive".
- Alternatives refused: Supabase Storage for previews (5 GB egress shared with the database; beyond it the whole project can answer 402 [S1][S2]); Drive files public by link (no expiry, API key in the page).
- No preview possible → name and "Non si vede su questo dispositivo" (BR15). `thumbnailLink` of Drive through our server can help for Drive files [G1].

## 5. Limits with direct upload
| Risk | Answer |
|---|---|
| Races on guest, total, service | one RPC reserves the declared size under a lock on the wedding row: checks window, switch, block, kind, guest, total, room; picks the service; writes the row `uploading`. Used = finished + reserved younger than 24 h, so an abandoned one frees itself with no job |
| Declared 5 MB, sends 5 GB | each part URL signs its exact `Content-Length` **[?]**; `finish` sums the real parts and aborts if different. Drive: size declared at the start (enforced? **[?]**), real `size` read after, deleted if different |
| Fake type | after the upload the server reads the first 4 KB and accepts only JPEG, PNG, WebP, GIF, HEIC/AVIF, MP4/MOV. Never SVG or HTML. The content type is set by the server |
| Orphans | daily job aborts uploads older than 24 h; R2 drops unfinished ones after 7 days by default [C8], B2 with a rule set at creation [B9]; weekly comparison list ↔ database |
| Space left | Drive: `storageQuota` less 1 GB. R2, B2: our own sum against 9.5 GB |

## 6. Download everything
1. **Folder on the computer** (File System Access): no zip, resumes file by file, any size. Chrome and Edge only [M1].
2. **Zip parts in the browser**, no compression, elsewhere: `client-zip` (MIT) streams them [Z1], but without a folder a part becomes a Blob: large sizes **[?]**; one dependency.
3. Manifest alone: not a download.

Recommended: 1 where it exists, 2 elsewhere, a CSV list in both. Files come straight from R2 and B2 (signed GET). For Drive the signed-in partner's browser gets a one-hour `drive.file` token (Google documents CORS with token [G11]); it can also delete, so only for partners with write. "Apri la cartella in Drive" is the zero-code way out.
Cost: R2 downloads are free [C9]; B2 free up to 3 times the month's **average** storage, then 0.01 USD/GB [B6]: low in the first days.

## 7. Abuse and security
| Topic | Design |
|---|---|
| QR address | 32 random bytes, derived as in ADR-0003 (only the hash in the database), `noindex`, replaceable |
| Who | QR: random device cookie, `httpOnly`, only its hash stored. Personal link: person id chosen among those who said yes |
| One Wi-Fi, many guests | as ADR-0003 §5: the IP counts only for **invalid** addresses, a working one is never blocked. Real limits per device and per wedding, not per IP; high ceiling on new devices per IP |
| Malware, illegal content | no antivirus on free plans: residual to accept. Type check, files never served from our domain except our previews, forced download for originals, report hides at once, block, delete |
| CSP | today `default-src 'self'` and `connect-src` fixed at build (`next.config.ts:23-41`). Only on the photo pages add `connect-src` and `media-src` for `www.googleapis.com`, `*.r2.cloudflarestorage.com`, `*.backblazeb2.com`. Wildcards because the account is known only at run time: small residual |
| Secrets | as ADR-0010: `secret-box.ts` with its own label and service names (limit 1,000 bytes, `secret-box.ts:32`; a Google refresh token is up to 512 [G10]), no grant on the column, access code, test before saving |
| Secret key | two new scopes in `eslint.config.mjs:105-116`: public photo RPCs, storage credentials |
| Proxy | `/rsvp/{token}` is matched on one segment only (`src/proxy.ts:48`): `/rsvp/{token}/foto` needs its own gate |
| Deletion | Drive `files.delete` skips the bin [G12]; **B2 keeps old versions if deleted by name** [B10]: delete by version id; R2 deletes. Then the CDN tag |

## 8. Data, spike, by hand
**Tables** (additive; new permission area only if Invitati is not reused):
| Table | Content | Read | Write |
|---|---|---|---|
| `photo_settings` | switch, stop, limits, visibility, QR id and hash | couple (RLS) | RPC, couple |
| `photo_services` | kind, order, state, cap, `secret_box` | couple, never the box | RPC, `service_role` |
| `photo_uploaders` | person **or** device hash, name, blocked | couple | public RPC |
| `photos` | uploader, service, key, kind, declared and real size, fingerprint, state (`uploading`, `ready`, `hidden`, `reported`, `deleting`), trial flag | couple | public RPC; couple via RPC |

`anon` gets nothing: guests go through `SECURITY DEFINER` functions for `service_role` only, closed sets of keys (ADR-0003, ADR-0008). `photos` keeps its row until the service confirms deletion.

**Spike** (throwaway page on a Preview; before Gate B):
| # | Prove | If it fails |
|---|---|---|
| S1 | Drive: browser PUT without token, with `Origin` sent by the server; 308 and `Range` readable; resume; wrong size; Personal mode token still alive after 7 days; `about.get` and delete with `drive.file` | ARC-2 |
| S2 | R2 and B2: signed parts with fixed length, CORS, `ListParts`, abort; B2 set up from the master key | length checked only at `finish`; CORS by hand |
| S3 | real iPhone and Android: HEIC and HEVC from Photos, size and bytes picked twice, preview, locked screen, 100 MB on mobile network | wording of AC4-AC5 |
| S4 | iPhone video on Android Chrome; signed video with seeking; CDN cache and purge of previews | BR15 more frequent |
| S5 | 500 MB and 2 GB zip in Safari and Firefox | smaller parts |

S1 can change the order of the releases. Local and CI tests need a stand-in for S3 and Drive (Storage is off in `supabase/config.toml:40`).

**The developer creates by hand:** a test Google account with a Personal mode project; a Backblaze account in EU Central; a Cloudflare account with R2 active (payment method); an iPhone and an Android phone for S3. Keys go in the local environment, never in the repo or in chat.

## 9. Free limits
Example (*assumption*): 100 guests, 2,000 files, 9 GB.
| Limit | Free | Expected |
|---|---|---|
| Vercel traffic to visitors | 100 GB/month [V4] | previews ~9 GB |
| Vercel function traffic | **10 GB/month** [V4] | ~0.5 GB in, plus cache misses; no originals. Beyond: the team can be paused [V5] |
| Vercel invocations | 1 million [V4] | ~10,000 for uploads, plus misses |
| Supabase | 5 GB egress [S1] | rows only: small |
| R2 | 10 GB; 1 M writes, 10 M reads; downloads free [C9] | ~12,000 writes |
| B2 | 10 GB; calls free; downloads 3x average [B6] | videos in the first days are the risk |
| Drive | 15 GB shared with Gmail (`storage-notes.md`); 325,000 units/min per user. From 2027-04-01 unenrolled projects are throttled at Standard limits, never charged [G6] | fine with the CDN cache |

## Sources
Google `developers.google.com/workspace/drive/api/`: **G1** `reference/rest/v3/files`, `guides/manage-downloads` · **G2** `guides/manage-uploads` · **G4** `guides/create-file` · **G6** `guides/limits` · **G7** `reference/rest/v3/about` · **G9** `guides/api-specific-auth` · **G12** `reference/rest/v3/files/delete`. **G3** `cloud.google.com/storage/docs/resumable-uploads`. `support.google.com/cloud/answer/`: **G5** `15544987` · **G8** `15549945`. `developers.google.com/identity/protocols/`: **G10** `oauth2` · **G11** `oauth2/javascript-implicit-flow`.
Cloudflare `developers.cloudflare.com/`: **C1** `r2/get-started` · **C2** `r2/api/tokens` · **C3** `billing/get-started/create-billing-profile` · **C4** `r2/api/s3/presigned-urls` · **C5** `r2/buckets/cors` · **C6** `r2/objects/multipart-objects` · **C7** `r2/api/s3/api` · **C8** `r2/buckets/object-lifecycles` · **C9** `r2/pricing`.
Backblaze `www.backblaze.com/`: **B1** `docs/cloud-storage-s3-compatible-api` · **B2** `docs/cloud-storage-cross-origin-resource-sharing-rules` · **B3** `docs/cloud-storage-large-files` · **B4** `cloud-storage/transaction-pricing`, `docs/cloud-storage-s3-compatible-app-keys` · **B5** `docs/cloud-storage-data-regions` · **B6** `cloud-storage/pricing`, `sign-up/cloud-storage` · **B7** `docs/cloud-storage-application-keys`, `docs/cloud-storage-application-key-capabilities` · **B8** `apidocs/b2-create-bucket`, `apidocs/b2-create-key` · **B9** `docs/cloud-storage-lifecycle-rules` · **B10** `docs/cloud-storage-s3-compatible-api-bucket-versions`.
Vercel `vercel.com/docs/`: **V1** `manage-cdn-usage` · **V2** `functions/limitations` · **V3** `caching/cdn-cache/purge` · **V4** `plans/hobby` · **V5** `limits/fair-use-guidelines`. Supabase: **S1** `supabase.com/pricing` · **S2** `supabase.com/docs/guides/platform/billing-faq`.
**W1** WebKit `Source/WebKit/UIProcess/ios/forms/WKFileUploadPanel.mm` (lines 302, 690-704, 1073) · **M1** `github.com/mdn/browser-compat-data` · **M2** `caniuse.com/heif`, `caniuse.com/hevc` · **Z1** `github.com/Touffy/client-zip`.
