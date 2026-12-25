# FEAT-2026-034 — Fornitori e pagamenti: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Ok" to "fornitori e pagamenti: acconti, saldi e scadenze"; "procedi pure con la prossima feature" | R-20 | M | approved 2026-12-25 |

## Goal
The couple knows whom to pay, how much and when, and finds a supplier's phone number in one tap. Deposits, balances and due dates already exist in Soldi, but the way there is four steps long (estimated cost, "Porta in Soldi", agreed price, payment). One sheet must do it all: who, how much, deposit, balance.

## Scope
- **In:** a "Fornitori" page inside Soldi with contacts and money of each supplier; one sheet to add a supplier with agreed price, deposit and balance; start from the chosen location or from an estimated cost; a "Pagamenti" page with every payment by date; the supplier's name wherever a payment is shown; the Guida.
- **Out:** payments made by the app; bank data (IBAN included); file attachments; backup; budget warnings; invoices; automatic completion of tasks (R-21); messages sent to suppliers by the app.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| Partner with write on Soldi | everything here | — |
| Partner with read on Soldi | see suppliers, contacts, payments; call and write | add, change, delete, mark paid |
| Anyone without Soldi, guests, public pages | nothing | see any supplier data |

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | From Soldi, "Fornitori" is one tap away on phone and computer and says how many there are and how much is left to pay. |
| AC2 | "Aggiungi un fornitore" is one sheet: name (the only field required), agreed price, category (required once there is a price), deposit (amount, date, already paid or not), balance (what is left, date), phone, email, site, contact person, notes. Deposit and balance need an agreed price. |
| AC3 | Saving with an agreed price creates, in one go, the supplier, its Soldi item as "Concordato" and the payments. If anything fails nothing is saved and what was typed is still there; trying again never makes a second supplier. The item is called like the category, cost or location, never like the supplier. |
| AC4 | The balance is agreed minus deposit and follows while typing, until the couple changes it by hand. With no deposit it is the whole price. A balance above zero is saved as a payment "Saldo", even with no date; emptied, none is made. |
| AC5 | From the chosen location and from a counted estimated cost, "Aggiungi come fornitore" opens the same sheet with name, category and amount, and "È la stima: scrivete la cifra dell'accordo". An incomplete estimate leaves the amount empty. With the price left empty, a complete estimate stays as a linked "Previsto" item; an incomplete one is not linked and the sheet says so. The item stays linked as "Porta in Soldi" does today. If it is already in Soldi: a "Previsto" item becomes "Concordato" and keeps its previsto; one already agreed or with payments shows its money and only the supplier is saved; a cancelled one says so and offers to agree it again. |
| AC6 | The supplier's page shows agreed, paid, left to pay, next due date, its payments with "Segna pagato", and its contacts with "Chiama", "WhatsApp" and "Email"; a button appears only when its data is there. |
| AC7 | A supplier can have more than one Soldi item (for example dinner and cake); an item has at most one supplier, which can be changed or removed. Items not cancelled and without a supplier are listed as "Voci senza fornitore": from there you choose a supplier or add one. |
| AC8 | When the payments do not add up to the agreed price, the supplier says "Restano € 500 senza un pagamento" and offers to add it, or "I pagamenti superano il concordato di € 200", without blocking. |
| AC9 | "Pagamenti" lists the payments of agreed items: late first, then by month, then "Senza data", with one row "senza un pagamento" for each item not covered; then the paid ones, folded; last "Non contati", folded: payments of items cancelled or not agreed, with the reason. The page totals are the ones of Soldi. |
| AC10 | Next payments in Soldi and Home, and the Monday email, name the supplier when there is one. The Monday email lists only payments of agreed items, as Soldi does (today it also lists those of cancelled ones). |
| AC11 | Deleting a supplier erases its contacts for good and leaves its Soldi items and payments where they are; the confirmation says so. "Annulla" brings it back for about 10 seconds; after that nothing is left to recover. |
| AC12 | Two partners changing the same supplier never overwrite each other: the usual conflict dialog. Price and payments keep their own sheets. |
| AC13 | (second release) A payment due sends a reminder 7 days before and on the day, in the same daily email as the tasks, never two emails a day, with the same switch; a new date is reminded again, a paid or deleted payment is not. |
| AC14 | Phone and computer, 320 px to 1680 px, light and dark, full and near-empty: nothing sideways, aligned, axe clean. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Money and category live only in Soldi items and payments. A supplier has neither: its figures are sums of its items. | no duplicates |
| BR2 | Deposit greater than the agreed price: refused beside the field. Deposit equal to it: no balance. | developer, 2026-12-25 |
| BR3 | A payment with no date is allowed and is shown under "Senza data", never lost. | today it is in no list |
| BR4 | A cancelled item keeps its supplier; its payments count nowhere, as today, and are shown under "Non contati". | existing Soldi rule |
| BR5 | Names, phones, emails and notes of third parties never enter the change log, News, emails to others or analytics, as for guests (ADR-0002). Only the supplier's name may be in the couple's own emails. A name typed by hand in an item stays in the log: said in the Guida. | privacy |
| BR6 | "WhatsApp" only for numbers with + or 00 and Italian mobiles. A site without a scheme gets `https://`; other schemes are refused. | security |
| BR7 | At most 100 live suppliers. | like the costs |
| BR8 | Without the new table, or if its read fails, Soldi, Home and the emails work as today, without names. | release order |

## Non-functional requirements
Additive migration only, no existing row changed. RLS as the other Soldi tables. No new dependency or service. The Soldi page makes at most one more read, in parallel with the others.

## Decisions
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Is the location a supplier too? | yes | 2026-12-25 |
| D2 | Contracts and quotes as files? | no, not now; notes and a link are enough. Files need storage, to be decided with R-24 | 2026-12-25 |
| D3 | An email before a payment is due? | yes, 7 days before and on the day, in the same daily reminder as the tasks, to both; today only the Monday summary names payments. It ships as a second release, after the pages | 2026-12-25 |
| D4 | Date of the balance | chosen by the couple, with a shortcut "Il giorno del matrimonio" when the date is chosen; empty is allowed. The date is copied: it does not follow later changes | 2026-12-25 |
| D5 | A deposit already paid on an item later cancelled | the totals stay as today, and "Pagamenti" shows it under "Non contati" | 2026-12-25 |
| D6 | Starting from an estimate, is the amount already written as the agreed price? | yes, with "È la stima: scrivete la cifra dell'accordo" under it | 2026-12-25 |
| D7 | With no supplier yet, buttons by category ("Chi altro vi serve?") | yes, they open the sheet with the category chosen | 2026-12-25 |
