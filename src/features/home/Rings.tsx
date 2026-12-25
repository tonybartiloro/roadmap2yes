import { Users, Wallet, CalendarCheck } from "lucide-react";
import { plural } from "@/components/format";
import { Ring } from "@/components/Ring";
import { moneyOutlook } from "@/domain/budget";
import { formatEuroNb } from "@/lib/money";
import type { AnswersData, MoneyData } from "./box-data";
import type { PaymentsData, TaskProgress } from "./types";

/**
 * The three rings of the phone (design §6). A ring at zero never writes "0": it shows an icon and
 * what to do.
 */

export function AnswersRing({ data }: { data: AnswersData }) {
  const { total, yes, no, pending } = data;
  if (total === 0) {
    return (
      <Ring
        href="/invitati"
        name="Invitati"
        unit="aggiungi"
        icon={<Users aria-hidden className="size-6" />}
        label="Invitati: aggiungi i primi"
      />
    );
  }
  const answered = yes + no;
  return (
    <Ring
      href="/invitati"
      name="Risposte"
      unit={answered > 0 ? `su ${total}` : `0 su ${total}`}
      value={answered > 0 ? answered : undefined}
      icon={<Users aria-hidden className="size-6" />}
      // with no answer an empty ring: a full one of "waiting" reads as done
      segments={
        answered > 0
          ? [
              { value: yes, tone: "yes" },
              { value: no, tone: "no" },
              { value: pending, tone: "wait" },
            ]
          : []
      }
      total={total}
      label={`Risposte: ${yes} sì, ${no} no, ${pending} in attesa, su ${total}`}
    />
  );
}

/** Nothing committed in Soldi: the estimate alone. */
export const NOTHING_COMMITTED = { paid: 0, remaining: 0 } as const;

export function MoneyRing({
  data,
  committed = NOTHING_COMMITTED,
}: {
  data: MoneyData;
  committed?: PaymentsData["committed"];
}) {
  const { budgetCents, estimate } = data;
  const icon = <Wallet aria-hidden className="size-6" />;
  // The same count as Soldi.
  const { spent, percent, over } = moneyOutlook(budgetCents, committed, estimate);
  const overText = over > 0 ? `oltre di ${formatEuroNb(over)}` : null;
  if (percent === null || spent === null || budgetCents === null) {
    const unit =
      overText ??
      (estimate.state === "no_location"
        ? "senza la location"
        : estimate.state === "partial"
          ? "stima parziale"
          : budgetCents === null
            ? "da definire"
            : "da stimare");
    return <Ring href="/budget" name="Soldi" unit={unit} icon={icon} label={`Soldi: ${unit}`} />;
  }
  const unit = overText ?? formatEuroNb(spent);
  return (
    <Ring
      href="/budget"
      name="Soldi"
      unit={<span className="[overflow-wrap:anywhere]">{unit}</span>}
      value={`${percent}%`}
      segments={[{ value: Math.min(spent, budgetCents), tone: over > 0 ? "no" : "wait" }]}
      total={over > 0 ? 0 : budgetCents}
      label={`Soldi: spesa stimata ${formatEuroNb(spent)}, ${percent}% del budget${overText ? `, ${overText}` : ""}`}
    />
  );
}

export function TasksRing({ progress }: { progress: TaskProgress }) {
  const { done, total, overdue } = progress;
  const icon = <CalendarCheck aria-hidden className="size-6" />;
  const count = done > 0 ? `su ${total}` : `0 su ${total}`;
  // the wine part of the ring is said in words too: with nothing done it would read as work done
  const unit =
    total === 0 ? "da iniziare" : overdue > 0 ? `${count}, ${overdue} in ritardo` : count;
  return (
    <Ring
      href="/percorso"
      name="Attività"
      unit={unit}
      value={done > 0 ? done : undefined}
      icon={icon}
      segments={[
        { value: done, tone: "yes" },
        { value: overdue, tone: "no" },
      ]}
      total={total}
      label={
        total > 0
          ? `Attività: ${plural(done, "fatta", "fatte")} su ${total}, ${overdue} in ritardo`
          : "Attività: da iniziare"
      }
    />
  );
}
