# FEAT-2026-034 — Fornitori e pagamenti: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Ok" to "fornitori e pagamenti: acconti, saldi e scadenze"; "procedi pure con la prossima feature" | R-20 | M | in discussion |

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
| AC2 | "Aggiungi un fornitore" is one sheet: name (required), category (required), agreed price, deposit (amount, date, already paid or not), balance (what is left, date), phone, email, site, contact person, notes. Only name and category are needed to save. |
| AC3 | Saving with an agreed price creates, in one go, the supplier, its Soldi item as "Concordato" and the payments written. If anything fails, nothing is saved and what was typed is still there. |
| AC4 | The balance is worked out as agreed minus deposit and follows while typing, until the couple changes it by hand. |
| AC5 | From the chosen location and from a counted estimated cost, "Aggiungi come fornitore" opens the same sheet filled with name, category and amount. The Soldi item stays linked to that location or cost, as "Porta in Soldi" does today; if it is already in Soldi, that item is used and no second one is made. |
| AC6 | The supplier's page shows agreed, paid, left to pay, next due date, its payments with "Segna pagato", and its contacts with "Chiama", "WhatsApp" and "Email"; a button appears only when its data is there. |
| AC7 | A supplier can have more than one Soldi item (for example dinner and cake); an item has at most one supplier. Existing items without a supplier are listed as "Voci senza fornitore", with one tap to give them one. |
| AC8 | When the payments written do not add up to the agreed price, the page says "Restano € 500 senza un pagamento" and offers to add it. |
| AC9 | "Pagamenti" lists every payment of agreed items: late first, then by month, then "Senza data", then the paid ones folded, each with supplier, kind, amount and "Segna pagato". The totals "da pagare" and "pagati" are the ones of Soldi. |
| AC10 | Next payments in Soldi and Home, and the Monday email, name the supplier when there is one. |
| AC11 | Deleting a supplier leaves its Soldi items and payments where they are, says so first, and can be undone for a few seconds. |
| AC12 | Two partners changing the same supplier never overwrite each other: the usual conflict dialog. |
| AC13 | Phone and computer, 320 px to 1680 px, light and dark, full and near-empty: nothing sideways, aligned, axe clean. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Money lives only in Soldi items and payments. A supplier has no amounts of its own: its figures are sums of its items. | no duplicates |
| BR2 | Deposit greater than the agreed price: refused beside the field. Deposit equal to it: no balance. | proposed |
| BR3 | A payment with no date is allowed and is shown under "Senza data", never lost. | today it is in no list |
| BR4 | A cancelled item keeps its supplier; its payments not made are not to pay. | existing Soldi rule |
| BR5 | Names, phones, emails and notes of third parties never enter the change log, News, emails to others or analytics, as for guests (ADR-0002). | privacy |
| BR6 | Phone and site are written freely; "WhatsApp" only for a number it can use; the site only opens http(s) addresses. | security |
| BR7 | At most 100 live suppliers. | like the costs |
| BR8 | On a database without the new table the Soldi pages work as today. | release order |

## Non-functional requirements
Additive migration only, no existing row changed. RLS as the other Soldi tables. No new dependency or service. The Soldi page is not slower.

## Decisions
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Is the location a supplier too? | proposed: yes | |
| D2 | Contracts and quotes as files? | proposed: no, not now; notes and a link are enough. Files need storage, to be decided with R-24 | |
| D3 | An email before a payment is due? | proposed: yes, 7 days before and on the day, in the same daily reminder as the tasks, to both; today only the Monday summary names payments | |
| D4 | Date of the balance | proposed: chosen by the couple, with a shortcut "Il giorno del matrimonio" when the date is chosen; empty is allowed | |
