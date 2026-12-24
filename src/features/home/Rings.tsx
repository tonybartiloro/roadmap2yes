import { Users, Wallet, CalendarCheck } from "lucide-react";
import { plural } from "@/components/format";
import { Ring } from "@/components/Ring";
import { formatEuroNb } from "@/lib/money";
import type { AnswersData, MoneyData } from "./box-data";
import type { TaskProgress } from "./types";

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

/** What the ring and the tile say about the estimate against the budget. */
export function moneyFigures({ budgetCents, estimate }: MoneyData) {
  if (budgetCents === null || estimate.state !== "ready") return null;
  const free = budgetCents - estimate.cents;
  // Never 100% when something is over, however little.
  const exact = budgetCents > 0 ? (estimate.cents / budgetCents) * 100 : 100;
  const percent = free < 0 ? Math.max(101, Math.round(exact)) : Math.min(100, Math.round(exact));
  return { free, percent };
}

export function MoneyRing({ data }: { data: MoneyData }) {
  const { budgetCents, estimate } = data;
  const icon = <Wallet aria-hidden className="size-6" />;
  const figures = moneyFigures(data);
  if (!figures) {
    const unit =
      estimate.state === "no_location"
        ? "senza la location"
        : estimate.state === "partial"
          ? "stima parziale"
          : budgetCents === null
            ? "da definire"
            : "da stimare";
    return <Ring href="/budget" name="Soldi" unit={unit} icon={icon} label={`Soldi: ${unit}`} />;
  }
  const spent = estimate.state === "ready" ? estimate.cents : 0;
  const over = figures.free < 0;
  const unit = over ? `oltre di ${formatEuroNb(-figures.free)}` : formatEuroNb(spent);
  return (
    <Ring
      href="/budget"
      name="Soldi"
      unit={<span className="[overflow-wrap:anywhere]">{unit}</span>}
      value={`${figures.percent}%`}
      segments={[{ value: Math.min(spent, budgetCents!), tone: over ? "no" : "wait" }]}
      total={over ? 0 : budgetCents!}
      label={`Soldi: spesa stimata ${formatEuroNb(spent)}, ${figures.percent}% del budget${over ? `, ${unit}` : ""}`}
    />
  );
}

export function TasksRing({ progress }: { progress: TaskProgress }) {
  const { done, total, overdue } = progress;
  const icon = <CalendarCheck aria-hidden className="size-6" />;
  const count = done > 0 ? `su ${total}` : `0 su ${total}`;
  // the wine part of the ring is said in words too: with nothing done it would read as work done
  const unit = total === 0 ? "da iniziare" : overdue > 0 ? `${count}, ${overdue} in ritardo` : count;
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
