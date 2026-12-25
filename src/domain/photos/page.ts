/** The one clear state of the guest's page (AC2, BR1, BR12), in words. */
export type ClosedState = "not_open" | "stopped" | "closed" | "unavailable";

const day = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", day: "numeric", month: "long" });

/** "11 giugno", "1° luglio" for a "YYYY-MM-DD". */
export function dayText(date: string): string {
  const text = day.format(new Date(`${date}T00:00:00Z`));
  return text.startsWith("1 ") ? `1° ${text.slice(2)}` : text;
}

/** "dall'8 giugno", "dall'11 giugno", "dal 12 giugno". */
export function fromDay(date: string): string {
  const text = dayText(date);
  return /^(8|11) /.test(text) ? `dall'${text}` : `dal ${text}`;
}

/** "fino all'8 giugno", "fino al 12 giugno". */
export function untilDay(date: string): string {
  const text = dayText(date);
  return /^(8|11) /.test(text) ? `fino all'${text}` : `fino al ${text}`;
}

/** `couple` = "Jolanda e Tito", empty when the names are not there. */
export function stateText(
  state: ClosedState,
  { opensOn, couple }: { opensOn: string | null; couple: string },
): { title: string; text: string } {
  const them = couple || "gli sposi";
  switch (state) {
    case "not_open":
      return opensOn
        ? {
            title: `Potrai caricare ${fromDay(opensOn)}`,
            text: "Il giorno prima del matrimonio. Inquadra di nuovo il codice: la pagina è questa.",
          }
        : {
            title: "Non è ancora il momento",
            text: `Potrai caricare quando ${them} avranno scelto la data.`,
          };
    case "closed":
      return {
        title: "La raccolta è chiusa",
        text: `Grazie per le foto. Se ne cerchi una, chiedila a ${them}.`,
      };
    // BR12: the guest never reads why.
    case "stopped":
    case "unavailable":
      return {
        title: "Per ora non si può caricare",
        text: "Le tue foto restano sul telefono: riprova più tardi.",
      };
  }
}
