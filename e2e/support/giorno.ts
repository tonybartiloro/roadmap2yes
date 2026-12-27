/** A wedding ready for the page of the day. Invented data only: Jolanda and Tito, Villa dei Cipressi. */
import type { Page } from "@playwright/test";
import { addMoments, type Moment } from "./programma";
import {
  addGuest,
  addGuestTable,
  agreedItem,
  chooseDate,
  chooseLocation,
  coupleAnswer,
  romeDate,
  saveSupplier,
  seedWedding,
  type SeededWedding,
} from "./seed";

/** Never to be found in the page of the day or in the copy of the phone. */
export const PRIVATE = {
  diet: "DIETA-canarino-41c2",
  guestNote: "NOTA-OSPITE-41c2",
  guestEmail: "canarino.41c2@example.test",
  supplierNote: "NOTA-FORNITORE-41c2",
  supplierEmail: "fornitore.41c2@example.test",
  cents: 987_654,
} as const;

export const DAY_MOMENTS: readonly Moment[] = [
  { starts: "16:00", title: "Cerimonia", place: "Pieve di San Romolo" },
  { starts: "18:30", title: "Aperitivo", place: "Limonaia" },
  { starts: "20:00", title: "Cena", place: "Sala grande", note: "Tavoli sul prato se non piove." },
  { starts: "23:00", title: "Taglio della torta" },
  { starts: "23:30", title: "Party", audience: "party", place: "Terrazza" },
  { starts: "01:00", title: "Spaghettata di mezzanotte" },
];

export async function seedGiorno(options: { date?: string | null; empty?: boolean } = {}) {
  const day = options.date === undefined ? romeDate(200) : options.date;
  const w = await seedWedding({
    templateTasks: false,
    names: { a: "Jolanda", b: "Tito" },
    scenarios: day ? [{ kind: "fixed", date_from: day, label: "Prova" }] : [],
  });
  if (day) await chooseDate(w);
  if (!options.empty) await fill(w);
  return { w, day };
}

async function fill(w: SeededWedding) {
  await chooseLocation(w, "Villa dei Cipressi", "Fiesole");
  await addMoments(w, DAY_MOMENTS);
  await saveSupplier(
    w,
    {
      name: "Petali di Campo",
      contact_name: "Ada Fiori",
      phone: "333 000 0001",
      email: PRIVATE.supplierEmail,
      notes: PRIVATE.supplierNote,
    },
    await agreedItem(w, "fiori-allestimento", "Fiori", PRIVATE.cents),
  );
  await saveSupplier(w, { name: "Banchetti Aurora", phone: "055 000 0002" });
  await saveSupplier(w, { name: "Scatti di Sole", contact_name: "Bruno" });
  const two = await addGuestTable(w, "Tavolo 2", { capacity: 8 });
  const three = await addGuestTable(w, "Tavolo 3", { capacity: 8 });
  const add = (firstName: string, lastName: string, tableId: string | null) =>
    addGuest(w, { firstName, lastName, tableId });
  const pina = await addGuest(w, {
    firstName: "Zia",
    lastName: "Pina",
    tableId: three,
    notes: PRIVATE.guestNote,
    email: PRIVATE.guestEmail,
  });
  const nina = await add("Nina", "Łukasz", two);
  const carlo = await add("Carlo", "Esempio", two);
  const no = await add("Rinuncia", "Esempio", two);
  await add("Attesa", "Esempio", three);
  await add("Senza", "Posto", null);
  await coupleAnswer(w, pina, "yes", { diet: ["vegetarian"], note: PRIVATE.diet });
  await coupleAnswer(w, nina, "yes");
  await coupleAnswer(w, carlo, "yes");
  await coupleAnswer(w, no, "no");
}

/** What the phone holds: registrations, names of the caches, the kept document. */
export function onThePhone(page: Page) {
  return page.evaluate(async () => {
    const names = await caches.keys();
    const kept = await caches.match("/giorno", { ignoreVary: true });
    return {
      workers: (await navigator.serviceWorker.getRegistrations()).length,
      caches: names,
      kept: kept ? await kept.text() : null,
    };
  });
}
