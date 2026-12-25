# R-24 storage, prices read 2026-12-25 (USD, excl. VAT), 12 months at a fixed size, few downloads
| Service | free | GB-month | download | 50 GB/yr | 200 GB/yr | 500 GB/yr |
| Backblaze B2 | 10 GB | 0.00695 (pricing page; transaction page says 0.005, unresolved) | free up to 3x stored, then 0.01 | ~3 | ~16 | ~41 |
| Cloudflare R2 | 10 GB | 0.0185 from 2027-01-01 (0.015 before) | free | ~9 | ~42 | ~109 |
| Supabase Pro | free plan: 1 GB, max 50 MB per file | 25/month incl. 100 GB, then 0.0213 | 250 GB/month incl. | 300 | ~326 | ~402 |
| Vercel Blob | 1 GB on Hobby, blocked 30 days beyond | 0.023 (example) | 0.05/GB | not on free plan | | |
| Cloudflare Stream | video only, 5/month per 1000 minutes | | | | | |
| Google One | 15 GB free, 100 GB EUR 1.99/month, 2 TB 9.99 | consumer, not an app storage | | | | |
To check before the brief: card needed for the free tier, max file size, presigned/multipart from the browser and CORS (R2, B2), EU region, retention/deletion.
## User 2026-12-25 night: wants free options (Google Drive, iCloud) and SEVERAL services to choose from in the app, only for this feature.
Facts (official pages): Google 15 GB free shared Gmail/Drive/Photos; drive.file non-sensitive scope; "Testing" refresh tokens 7 days, publish "In production"; resumable session URI lasts one week, chunks multiple of 256 KB; browser PUT without token and CORS NOT documented: prove it first (fallback: chunks through our server). Google One 100 GB EUR 1.99/month.
OneDrive: createUploadSession gives a preauthenticated URL, personal accounts ok, chunks 320 KiB multiples < 60 MiB; free size not verified. Dropbox: 2 GB free, links max 150 MB: out.
iCloud: no official server API found; CloudKit = app's own container, 99 USD/year. Shared album (iOS 27): originals, counts on owner's iCloud, max 100 participants incl. owner; older: 2048 px, 720p. iCloud Drive folder shared by link, "Edit", sign-in or confirm email.
