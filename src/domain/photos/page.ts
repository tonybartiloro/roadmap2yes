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

export function stateText(
  state: ClosedState,
  dates: { opensOn: string | null; closesOn: string | null },
): { title: string; text: string } {
  switch (state) {
    case "not_open":
      return dates.opensOn
        ? {
            title: "Non è ancora il momento",
            text: `Potrai caricare ${fromDay(dates.opensOn)}. Torna qui quel giorno.`,
          }
        : {
            title: "Non è ancora il momento",
            text: "Potrai caricare quando gli sposi avranno scelto la data.",
          };
    case "stopped":
      return {
        title: "Caricamenti in pausa",
        text: "Gli sposi hanno fermato i caricamenti. Le tue foto restano sul telefono: riprova più tardi.",
      };
    case "closed":
      return {
        title: "Caricamenti chiusi",
        text: dates.closesOn
          ? `Si poteva caricare ${untilDay(dates.closesOn)}. Grazie di cuore!`
          : "Non si può più caricare. Grazie di cuore!",
      };
    case "unavailable":
      return {
        title: "Per ora non si può caricare",
        text: "Le tue foto restano sul telefono: riprova più tardi.",
      };
  }
}
