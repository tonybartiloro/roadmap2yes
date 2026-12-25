import type { ReactNode } from "react";
import { Clock, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AMOUNT } from "./parts";

/** The columns of a row from 1024 px; the headings above the rows use them too. */
export const PAYMENT_COLUMNS =
  "lg:grid-cols-[4.5rem_minmax(0,1fr)_6rem_8.5rem_2.75rem] lg:gap-x-2 lg:px-4 xl:grid-cols-[6rem_minmax(0,1fr)_7rem_9.5rem_2.75rem] xl:gap-x-3.5 xl:px-5";

/**
 * One payment, on the supplier's page and in "Pagamenti". Two lines: title and amount, then the
 * detail and the commands. With `columns`, from 1024 px it is one line: date, title · note, amount,
 * command, pencil; those widths are fixed, so rows of different groups stay in column.
 */
export function PaymentRow({
  title,
  amount,
  detail,
  tone,
  name,
  onPaid,
  onEdit,
  editWide,
  onAdd,
  columns,
  className,
  testId,
}: {
  title: ReactNode;
  /** Already formatted. */
  amount: string;
  detail: string;
  /** Colour of the detail; "late" also has a clock. */
  tone?: "late" | "paid";
  /** Completes the names of the commands: "Segna pagato, <name>". */
  name: string;
  /** Absent: no "Segna pagato" (paid, not counted, read only). */
  onPaid?: () => void;
  /** Absent: no pencil. */
  onEdit?: () => void;
  /** The pencil is only there from 1024 px. */
  editWide?: boolean;
  /** "Aggiungi", for what has no payment yet (instead of "Segna pagato"). */
  onAdd?: () => void;
  /** `note` follows the title, `below` goes under it. */
  columns?: { readonly date: string; readonly note?: string; readonly below?: string };
  className?: string;
  testId?: string;
}) {
  const toneClass =
    tone === "late"
      ? "text-destructive font-semibold"
      : tone === "paid"
        ? "text-success"
        : "text-muted-foreground";
  const clock =
    tone === "late" ? <Clock aria-hidden className="mr-1.5 inline size-4 align-[-3px]" /> : null;

  return (
    <li
      data-testid={testId}
      className={cn(
        "border-border grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-t py-2 first:border-t-0",
        columns && cn("lg:min-h-16 lg:py-2.5", PAYMENT_COLUMNS),
        className,
      )}
    >
      {columns ? (
        <span className={cn("hidden text-sm lg:block", toneClass)}>
          {clock}
          {columns.date}
        </span>
      ) : null}
      <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">
        {title}
        {columns?.note ? (
          <span className="text-muted-foreground hidden font-normal lg:inline">
            {" · "}
            {columns.note}
          </span>
        ) : null}
        {columns?.below ? (
          <span className="text-muted-foreground hidden text-sm font-normal lg:block">
            {columns.below}
          </span>
        ) : null}
      </span>
      <span className={cn(AMOUNT, "justify-self-end font-semibold")}>{amount}</span>
      <span className={cn("min-w-0 text-sm", toneClass, columns && "lg:hidden")}>
        {clock}
        {detail}
      </span>
      {/* From 1024 px the two commands are cells of the row's own grid. */}
      <span
        className={cn("flex min-h-11 items-center justify-end gap-1", columns && "lg:contents")}
      >
        {onPaid || onAdd ? (
          <Button
            type="button"
            variant="ghost"
            // the words, not the padding, end under the amount
            className={cn(
              "px-2",
              // on a computer what is late stands out, the others are outlined
              columns &&
                (tone === "late"
                  ? "lg:bg-primary lg:text-primary-foreground lg:hover:bg-primary/90"
                  : "lg:border-input lg:border"),
              (!onEdit || editWide) && "-mr-2",
              columns && "lg:mr-0 lg:w-full",
            )}
            aria-label={`${onPaid ? "Segna pagato" : "Aggiungi"}, ${name}`}
            onClick={onPaid ?? onAdd}
          >
            {onPaid ? (
              "Segna pagato"
            ) : (
              <>
                <Plus aria-hidden className="size-4" />
                Aggiungi
              </>
            )}
          </Button>
        ) : columns ? (
          <span aria-hidden className="hidden lg:block" />
        ) : null}
        {onEdit ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            // the icon, not its 44 px target, ends under the amounts
            className={cn(
              "text-foreground -mr-3.5",
              columns && "lg:mr-0",
              editWide && "max-lg:hidden",
            )}
            aria-label={`Modifica il pagamento, ${name}`}
            onClick={onEdit}
          >
            <Pencil aria-hidden className="size-4" />
          </Button>
        ) : columns ? (
          <span aria-hidden className="hidden lg:block" />
        ) : null}
      </span>
    </li>
  );
}
