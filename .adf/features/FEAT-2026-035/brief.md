# FEAT-2026-035 — Foto e video degli ospiti: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "gli ospiti potranno caricare foto e video della giornata? Perché quella è una cosa che vorrei" | R-24 | L | approved 2026-12-25 |

## Goal
On the wedding day a guest frames a QR code and sends photos and videos from the phone, with no account. The couple finds them all in the app, in original quality, with the name of who took them, and takes them home. The files live in free storage the couple connects; guests never have to know about it.

## Scope
- **In:** connecting the storage services; one public QR; upload from the QR and from the personal link; limits; the guests' gallery; hiding, deleting, reporting; a trial before the day; downloading everything; a card to print; the Guida.
- **Out:** editing or converting videos; face recognition; comments and likes; albums; moving files from one service to another; a PIN on the QR; emails to guests about photos; more than one QR; uploads outside the window; iCloud, Dropbox, OneDrive, MEGA (D2).

## Releases
| Release | What the couple has at the end | AC |
|---|---|---|
| 1. The QR works | Google Drive and Backblaze, one or both, QR to share or print as an image, guests upload, the couple sees, deletes and downloads single files; trial | AC1-AC9, AC13 for these two |
| 2. Everybody sees | the guests' gallery with names, reporting, upload from the personal link | AC10-AC12 |
| 3. More room, and home | Cloudflare, "Scarica tutto", the table card | AC13 for Cloudflare, AC14, AC15 |

Backblaze is in release 1 because it asks for no card at sign-up: more room when Drive is full or stops, and the way out if Drive fails its trial. Sending from the browser to Google Drive is not documented: it is proven before Gate B (`feasibility.md` §8). If it fails, release 1 starts with Backblaze alone, Drive goes through our server or out, and the developer is told.

## Users and permissions
"Permission" is the one of Invitati: no new area.

| Role | Can | Cannot |
|---|---|---|
| Partner with write | everything here; connecting or removing a service also asks for the access code, as Servizio email | — |
| Partner with read | see gallery, names, space used; download single files | hide, delete, change limits, services, QR; make a trial; "Scarica tutto" (for Drive it needs a permission that can also delete) |
| Guest from the personal link, after a yes | upload with their name from the list, see the gallery, delete their own, report | see who else is invited, services, limits of others |
| Guest from the QR | the same, with a typed name | the same |
| Whoever only has the QR address | exactly what a guest from the QR can: the app cannot tell them apart (BR6) | — |
| Anyone else, search engines | nothing | — |

## User stories
- As a guest, I want to send my photos in a minute without signing up, so that I actually do it at the table.
- As a guest who confirmed, I want my own link to know my name already.
- As the couple, we want every photo with its author, and to take away at once one that should not be there.
- As the couple, we want to try it before the day, and to have everything on our computer after.
- As a person in a photo, I want it taken down without having to explain.

## Acceptance criteria
| # | Criterion |
|---|---|
| **R1** | |
| AC1 | In Opzioni, "Foto degli ospiti" connects Google Drive or Backblaze with a step-by-step guide with pictures. Google: the couple creates a small Google project ("Personal mode"), pastes two codes and gives consent; the guide says first that only the Google account that created it can connect. Backblaze: the guide says to choose the European region at sign-up, because it cannot be changed; the main key is used once and not kept. A small test file is written, read and deleted: only if all three work can the service be used. The page shows state and space used / available. The app sees only the files it put there; no code or key is ever shown again. With no usable service the feature cannot be switched on, and the page says why. |
| AC2 | Switched on, the couple has one QR and its address, to copy, share or save as an image. The page behind it has one clear state: not open yet ("Potrai caricare dall'11 giugno"), open, stopped, closed, not available. Uploads open at 00:00 of the day before the wedding and close at 23:59 of the 30th day after, Rome time. "Ferma i caricamenti" and "Riapri" act at once, within the window. |
| AC3 | Before the first upload from the QR the guest types a name (2-40 characters) and sees, on the same screen, the information of BR9 with "Ho capito". Without both nothing is sent. The phone remembers them; "Cambia nome" also renames what that phone already sent. |
| AC4 | The guest picks many photos and videos at once from the phone. Each has its own progress and ends as "Caricata" or with a reason. The app keeps the file as the phone gives it, without reducing it; an iPhone may convert a photo or video while handing it over, and the Guida says so plainly. A file that cannot go is refused **before** sending and does not stop the others: too big, over the space left, not a photo or video, videos switched off (texts in BR13). |
| AC5 | If the network drops, the upload waits and goes on by itself from where it was, with "Aspetto la connessione". While sending, the page says "Tieni aperta questa pagina". If it is closed, on return it says how many did not finish and asks to pick them again: those already arrived are recognised and skipped ("Già caricata"), a half-sent one never appears in the gallery. |
| AC6 | The couple sets the maximum for a photo, a video, a guest and in total, and photos only or photos and videos (start: 15 MB, 100 MB, 200 MB, all the usable space, both). The guest always sees the space left ("Ti restano 120 MB"). The limits hold even when many files, or many guests, arrive together or the page is bypassed. |
| AC7 | The couple's page shows all files, newest first, with name, "dal QR" or "dal link", day and time; filters by person and by photo / video; opens and downloads one; selects several and deletes them after a confirmation that says the number and "Non si può annullare". Deleted means gone from the service too, not in its bin, and the space comes back. If the service does not answer, the file is hidden at once and "Da eliminare" is retried until done. |
| AC8 | "Fai una prova" gives a link and a QR valid 72 hours that behave like the real page, with the band "È una prova: gli ospiti non la vedono", also before the window and with no date. Trial files never reach guests, limits of guests or "Scarica tutto"; "Elimina le prove" removes them. |
| AC9 | A guest sees their own files and deletes any of them for good after a confirmation. From the QR this works on the same phone and browser; elsewhere the page says to ask the couple. The couple can block who uploads ("Blocca"): their files are hidden from guests and that phone, or that person, cannot send any more; "Sblocca" undoes both. |
| **R2** | |
| AC10 | From the QR and from the personal link guests see everybody's photos and videos with the name of who sent them, in a light version, loaded little by little. Each photo can be saved in the light version; videos are only watched (P4). Videos can be watched whichever service holds them, Google Drive included: how is the architect's choice, within the free limits. When the month's free traffic is over, guests see a still picture with "Questo video per ora non si può guardare qui"; the couple can still download it. A new upload is visible at once, or after the couple's "Mostra" when "Prima le guardiamo noi" is on (P1). "Nascondi" and "Mostra" take effect at the next loading. |
| AC11 | Every photo and video of others has "Chiedi di toglierla", with no name and no reason required. The file is hidden from guests at once and the couple finds it first in the list and in Home, with "Rimettila" and "Elimina". One put back by the couple is not hidden again by another report: the couple is only told. |
| AC12 | A personal link shows "Foto e video" only when the feature is on and at least one of its people said yes, also with answers closed. With one yes the name is already there; with several, "Chi sei?" lists only those, the phone remembers it and it can be changed. Files belong to the person: a new link, another group or a corrected name keeps them. Before the window it says from when. |
| **R3** | |
| AC13 | (Drive and Backblaze in R1, Cloudflare in R3) The services can be on together. Each file goes whole to the first one that works and has room, in one order for photos and videos: Google Drive, Cloudflare, Backblaze. If it fails halfway the file starts again on the next without the guest doing anything. Cloudflare's guide says before the first step that it asks for a payment method (P10). The couple sees state, files and space of each. "Non usarlo più" stops new files and leaves the old ones visible; "Scollega" says how many files it holds and that they stay there but disappear from the app until the same account is connected again. |
| AC14 | From a computer "Scarica tutto" gives all files, hidden ones included, saying number and size first. With Chrome or Edge they go into a folder the couple chooses, and an interrupted download goes on from the missing files. With other browsers they come in numbered zip parts, of a size fixed after a trial: a part that fails is repeated alone, the parts done stay ticked, and the page suggests Chrome or Edge. Names are like `2027-06-12_18-40_Anna_0012.jpg`. If some files cannot be read, a list says which. On a phone the page explains to use a computer, and offers single files. |
| AC15 | "Cartoncino da stampare" makes a PDF with the QR: small cards, four on an A4 sheet, or one A4 sign. Style and colours are those of the invitations (matrimonio or party); the title and the line are editable; the code is always dark on white with its margin. It can be read by a phone camera from the printed sheet. |

## Business rules and edge cases
"Proposed" = from the product-owner, approved at Gate A.

| # | Rule / case | Source |
|---|---|---|
| BR1 | **Window.** It follows the chosen wedding date. Date moved: the window moves, files stay. Date not chosen: everything can be prepared and tried, uploads stay closed and the couple reads why. | D7; proposed |
| BR2 | **Until when guests see.** To the end of the uploads; the couple can extend it for the QR up to one year after the wedding. Personal links expire 30 days after the date, as today: after that guests use the QR. | P3 |
| BR3 | **Who a guest is.** Personal link: the person. QR: the phone (browser). Clearing the browser gives a new allowance: accepted, the total limit protects. At most 300 files per guest as well. Many phones on the same Wi-Fi of the location are normal and must never be blocked as abuse. | D7; proposed |
| BR4 | **Lowering a limit** never deletes and never stops a file already on its way. Who is over reads "Hai finito il tuo spazio" and can delete something. Raising it works at once. | proposed |
| BR5 | **Names.** The couple sees "dal link" (chosen from the list) or "dal QR" (typed); guests see only the name. Two people typing "Anna" stay two, shown as "Anna" and "Anna (2)". The couple can correct a typed name. A forwarded personal link still uploads under that name: said in the Guida. | D4; proposed |
| BR6 | **The QR leaks.** Its address cannot be guessed and is not indexed. "Cambia il codice" switches off the old one at once, after warning that the printed cards stop working; files and personal links are untouched. Who came from the old QR frames the new one and, on the same phone, finds their files again. | proposed |
| BR7 | **Said no or never answered:** nothing in the personal link; they can use the QR. Yes changed to no: the section disappears, files stay. A yes written by the couple counts. **Party only:** same page, same gallery. | P6 |
| BR8 | **Person deleted for good** from Invitati: their name disappears from the photos ("Un ospite") and the confirmation says how many there are; the files stay until the couple deletes them. | as the copies of the invitations; proposed |
| BR9 | **Information before uploading**, in plain words: who sees the files and until when; that they are kept in an online space chosen by Jolanda and Tito (their names), who can download them; that they are kept until the couple deletes them; how to delete one's own and how to ask for a picture to be removed; "Carica solo foto che le persone ritratte sarebbero contente di vedere qui. Per i bambini, chiedi prima ai genitori." Always reachable from the page. The text is not legal advice: the couple can have it checked. | privacy; proposed |
| BR10 | **Place of a photo.** The original may contain where it was taken: it reaches only the couple. The light version for guests never does. A video is shown as it is, and may contain it: one more reason for no download (P4); said in the information. | privacy |
| BR11 | **Space.** The app stops before the free allowance ends: 1 GB left free in Google (it is shared with mail and photos of that account), 0.5 GB in the others (they stop at 9.5 GB). A file being sent has its space reserved; if it is not finished within a day the space comes back. | P7 |
| BR12 | **Service full, revoked, not answering.** The next one is used. With none left the guest reads "Per ora non si può caricare. Le tue foto restano sul telefono: riprova più tardi", without the cause; the couple has a notice in Home with the service and what to do. Files of an unreachable service are not shown to guests; the couple sees "Non raggiungibile", never "eliminata". A video that cannot be played, because the service's free downloads are used up, becomes a still picture as in AC10. Connecting another service later does not move the files already sent. | proposed |
| BR13 | **Refusals say what to do:** "Questo video è di 140 MB, il massimo è 100 MB. Accorcialo dal telefono e riprova" · "Ti restano 12 MB: questa foto è di 14 MB" · "Si possono caricare solo foto e video" · "Qui si caricano solo foto". The kind is decided by the content, not by the file name. | D7; proposed |
| BR14 | **Duplicates.** The same file twice from the same guest is kept once. From two guests, both stay. | proposed |
| BR15 | **A format this phone cannot show** (some iPhone photos and videos) is accepted anyway: in the gallery it has the name and "Non si vede su questo dispositivo"; the couple downloads the original. | original quality, D7 |
| BR16 | **Guests never read the service's name** in a text, error, address of a page or file name. Inspecting the phone's traffic with technical tools can reveal it. | D2; P8 |
| BR17 | **After one year** nothing is deleted. From 30 days before, Home suggests "Scarica tutto". Files changed or deleted directly in the service are the couple's responsibility: the app shows "Non c'è più". | D7 |
| BR18 | **Deleting everything.** "Elimina tutte le foto e i video" asks to type a word, proposes to download first, removes the files from the services and says if some are left. The app has no deletion of the wedding or the account today: if it comes, it must start from this. Disconnecting never deletes. | existing behaviour; proposed |
| BR19 | **Switching the feature off** closes QR and section in the links; files, settings and the same QR are there when it is switched on again. | proposed |
| BR20 | **Two partners** changing the same settings: the usual conflict dialog. Hiding or deleting twice the same file is not an error. | existing behaviour |
| BR21 | News and change log say what the couple did (service connected, QR changed, uploads stopped), with numbers, never guests' names or pictures. | ADR-0002 |

## Non-functional requirements
- **Security:** anonymous uploads, so limits, kind of file and window are checked by the server too; service keys encrypted and never sent to a browser; a guest's request can never read, replace or delete the files of others; attempts limited as on the answers page, without BR3's false positives. Dedicated security review.
- **Cost:** free plans only. The app stops at its own limits (BR11): it is our count, not a guarantee of the service, and for Cloudflare we found no spending cap. The guide says so.
- **Weak network and phones:** the guest's page is usable on a slow mobile network and inside the browser opened by the camera or WhatsApp; if that browser cannot pick files, it says to open the page in the normal one.
- **Guests on the phone first; the couple on phone and computer,** 320 px to 1680 px, light and dark, screen reader and keyboard, axe clean. Progress is announced, not only coloured. A gallery of 3000 files stays smooth.
- **Without the feature** the answers page, Invitati and Opzioni work as today. Additive migration only.
- **Public repository:** examples and test pictures are invented (Jolanda and Tito, Anna, Luca, "Tenuta di Castelvecchio").

## Decisions
Taken by the developer on 2026-12-25; full text in `log.md`, same numbers.

| # | Decision |
|---|---|
| D1-D2 | Google Drive, Cloudflare R2, Backblaze B2 together, in this order, at least one; guests never see which. One order for photos and videos (P9) |
| D3 | 15 MB photo, 100 MB video, 200 MB per guest, changeable |
| D4 | one public QR with a typed name; the personal link after the yes, with a certain name |
| D5-D6 | guests see the others' files with names; the couple downloads everything |
| D7 | original quality; from the day before to 30 days after; one year, nothing deleted by itself; stop button; photos only or both; per phone without a personal link, plus a total; refusal before sending |

Decided at Gate A, 2026-12-25: P1-P8 and P10 as proposed, P9 rejected.

| # | Question | Answer | Why |
|---|---|---|---|
| P1 | Are photos visible to guests at once? | Yes; "Prima le guardiamo noi" can be switched on at any time | on the day nobody has time to approve; the fun is seeing them immediately |
| P2 | What happens when someone asks to remove a picture? | Hidden at once, then the couple decides | a wrong picture of a child must not wait; a joke report is undone with one tap |
| P3 | Until when do guests see the gallery? | 30 days after the wedding, extendable by the couple up to one year from the QR | same day as uploads and personal links: one date to remember |
| P4 | Can guests save the others' files? | Photos yes, one at a time, in the light version; videos only watched | originals can reveal where they were taken, and videos use a lot of traffic |
| P5 | A link for a whole family: who is uploading? | "Chi sei?" among those who said yes; 200 MB each | the name is certain, as asked, without new links |
| P6 | Who said no or never answered, and party-only guests? | No and no answer: only from the QR. Party only: like everybody | the QR is the same for all, so different galleries would not hold |
| P7 | How much of the free space is used? | All but a small reserve (1 GB in Google, 0.5 GB in the others); at that point the app stops | a full Google account also stops receiving mail; beyond the free space the others charge |
| P8 | How strict is "guests never learn the service"? | Never written anywhere they can read; accepted that an expert inspecting the traffic could work it out | hiding it there too means passing every file through our server, which has 10 GB a month: one 100 MB video seen by 100 guests uses it all |
| P9 | May videos follow another order (Cloudflare, Backblaze, Google Drive)? | **Rejected: one order**, the developer's, for photos and videos | developer's choice; how guests watch the videos on Drive: AC10 |
| P10 | Is a card on Cloudflare acceptable? | It stays available and optional: the couple decides when they get there | it asks for a payment method even for the free part, and we found no spending cap; the app stops at 9.5 GB |

## Open questions
None.
