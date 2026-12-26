"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { formatLongDate, formatShortDate, plural } from "@/components/format";
import { Button } from "@/components/ui/button";
import { budgetTotals, budgetWarnings, categoryAmount, categoryTotals } from "@/domain/budget";
import { costLinkNote, costLinkState } from "@/domain/other-costs";
import { CostChangedHint } from "@/features/other-costs/CostChangedHint";
import { ConfirmDialog } from "@/features/guests/RecentlyDeleted";
import { AgreedChangedNotice } from "@/features/location-costs/AgreedChangedNotice";
import { EstimateChangedHint } from "@/features/location-costs/EstimateChangedHint";
import type { PlainDate } from "@/lib/dates/plain-date";
import { formatEuroNb } from "@/lib/money";
import { cn } from "@/lib/utils";
import { itemAgreedChange } from "./agreed-changes";
import {
  moveAndDeleteCategoryAction,
  removeCategoryAction,
  removeItemAction,
  restoreCategoryAction,
  restoreItemAction,
} from "./actions";
import { CategorySheet } from "./CategorySheet";
import { ItemSheet } from "./ItemSheet";
import { KIND_LABELS, budgetInput, STATUS_LABELS, UNDO_MS } from "./model";
import { costsGoText, MoveSheet } from "./MoveSheet";
import {
  AMOUNT,
  CARD_BOX,
  CARD_TITLE,
  Figures,
  ThinBar,
  WarningList,
  euroList,
  shareOf,
  type Figure,
} from "./parts";
import { PaymentSheet } from "./PaymentSheet";
import type { BudgetSnapshot, ItemView, LinkedCostView, PaymentView } from "./types";
import { usePaymentActions } from "./use-payment-actions";

/** Past the closing of a sheet, which gives the focus back to its own trigger. */
const FOCUS_AFTER_MS = 100;

type Sheet =
  | { kind: "category" }
  | { kind: "item"; item: ItemView | null }
  | { kind: "payment"; item: ItemView; payment: PaymentView | null }
  | { kind: "move" };

/**
 * One category (FEAT-2026-031): Assegnato and the totals, the warm notices, its items (Previsto /
 * Concordato / Annullata) and, under each agreed item, its payments. Deleting an empty category
 * has "Annulla"; one with items asks "Sposta in…" first.
 */
export function CategoryDetail({
  snapshot,
  categoryId,
  today,
  canWrite,
  wide = false,
}: {
  snapshot: BudgetSnapshot;
  categoryId: string;
  today: PlainDate;
  canWrite: boolean;
  /** In the right column of a computer: one card with an `h2`, not a page. */
  wide?: boolean;
}) {
  const router = useRouter();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [confirming, setConfirming] = useState(false);
  const close = (next: boolean) => {
    if (!next) setSheet(null);
  };
  const refresh = () => router.refresh();
  const payments = usePaymentActions({ partnerName: snapshot.partnerName, today });

  const category = snapshot.categories.find((c) => c.id === categoryId);
  if (!category) return null;

  const input = budgetInput(snapshot);
  const all = budgetTotals(input);
  const totals = categoryTotals(category, snapshot.items, snapshot.payments);
  const items = snapshot.items.filter((i) => i.categoryId === category.id);
  const costCount = snapshot.costCounts?.[category.id] ?? 0;
  const itemIds = new Set(items.map((i) => i.id));
  const warnings = budgetWarnings(input, all).filter(
    (w) =>
      (w.kind === "category-over" && w.categoryId === category.id) ||
      (w.kind === "item-overpaid" && itemIds.has(w.itemId)),
  );

  async function removeItem(item: ItemView) {
    const result = await removeItemAction({ itemId: item.id, version: item.version });
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "conflict") refresh();
      return;
    }
    toast(`«${item.description}» è stata tolta, con i suoi pagamenti.`, {
      duration: UNDO_MS,
      action: {
        label: "Annulla",
        onClick: async () => {
          const restored = await restoreItemAction({
            itemId: item.id,
            version: result.data.version,
          });
          if (restored.ok) toast("Voce rimessa al suo posto.");
          else toast.error(restored.message);
        },
      },
    });
  }

  async function undoCategory(version: number, name: string, movedTo?: string) {
    const restored = await restoreCategoryAction({ categoryId: category!.id, version });
    if (!restored.ok) toast.error(restored.message);
    else if (movedTo) toast(`«${name}» è tornata, vuota. Le voci restano in «${movedTo}».`);
    else toast(`«${name}» è tornata.`);
  }

  /** The row after the deleted one (or before it): taken while both are still in the list. */
  function neighbourRow(): HTMLElement | null {
    const rows = [
      ...document.querySelectorAll<HTMLElement>(
        '[aria-labelledby="categories-heading"] a[href^="/budget/"]',
      ),
    ];
    const at = rows.findIndex((a) => a.getAttribute("href") === `/budget/${categoryId}`);
    return rows[at + 1] ?? rows[at - 1] ?? null;
  }

  /** The deleted category takes the focus with it: after the dialogs have given theirs back. */
  function focusRow(row: HTMLElement | null) {
    if (!wide) return;
    setTimeout(() => {
      (row?.isConnected ? row : document.getElementById("categories-heading"))?.focus();
    }, FOCUS_AFTER_MS);
  }

  function deleteCategory() {
    if (items.length > 0) setSheet({ kind: "move" });
    else if (costCount > 0) setConfirming(true);
    else void removeEmptyCategory();
  }

  async function removeEmptyCategory() {
    if (!category) return;
    const row = neighbourRow();
    const result = await removeCategoryAction({
      categoryId: category.id,
      version: category.version,
    });
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "conflict" || result.code === "category_not_empty") refresh();
      return;
    }
    const { name } = category;
    toast(`«${name}» è stata eliminata.`, {
      duration: UNDO_MS,
      action: { label: "Annulla", onClick: () => undoCategory(result.data.version, name) },
    });
    focusRow(row);
    router.push("/budget");
  }

  async function moveAndDelete(toId: string) {
    if (!category) return { ok: false, code: "unknown", message: "" } as const;
    const { name } = category;
    const target = snapshot.categories.find((c) => c.id === toId)?.name ?? "l'altra categoria";
    const row = neighbourRow();
    const result = await moveAndDeleteCategoryAction({ fromId: category.id, toId });
    if (!result.ok) {
      // After a partial success the page must show the items where they are now.
      if (
        result.code === "moved_not_deleted" ||
        result.code === "category_deleted" ||
        result.code === "category_not_found"
      ) {
        refresh();
      }
      return result;
    }
    toast(
      `${plural(result.data.moved, "voce spostata", "voci spostate")} in «${target}». «${name}» è stata eliminata.`,
      {
        duration: UNDO_MS,
        action: {
          label: "Annulla",
          onClick: () => undoCategory(result.data.version, name, target),
        },
      },
    );
    focusRow(row);
    router.push("/budget");
    return result;
  }

  /**
   * The linked cost's notice (FEAT-2026-013, AC12): the changed estimate with "Aggiorna il
   * previsto" while the item is "Previsto"; a deleted or uncounted cost only says so (no update).
   */
  const costHint = (item: ItemView, cost: LinkedCostView): ReactNode => {
    const cents = cost.cents === null ? null : BigInt(cost.cents);
    const state = costLinkState(
      item,
      { included: cost.included, deletedAt: cost.deletedAt },
      cents,
    );
    const note = costLinkNote(state);
    const agreed = itemAgreedChange(snapshot, item);
    return (
      <>
        {state === "stale" && cents !== null ? (
          <CostChangedHint
            item={item}
            cents={cents}
            partnerName={snapshot.partnerName}
            readOnly={!canWrite}
          />
        ) : null}
        {agreed ? (
          <AgreedChangedNotice
            item={item}
            change={agreed}
            partnerName={snapshot.partnerName}
            readOnly={!canWrite}
          />
        ) : null}
        {note ? (
          // Same as the location's state text: a polite status, read with the item.
          <p role="status" className="text-muted-foreground text-sm" data-testid="cost-link-note">
            {note}
          </p>
        ) : null}
        {state === "deleted" ? null : (
          <Link
            href={`/budget/costi#cost-${cost.id}`}
            className="text-primary inline-flex min-h-11 items-center underline underline-offset-4"
          >
            Vedi il costo
          </Link>
        )}
      </>
    );
  };

  /** The linked location's notice (FEAT-2026-006): the same component as on the Scelte card. */
  const hintFor = (item: ItemView): ReactNode => {
    const cost = snapshot.linkedCosts?.find((c) => c.id === item.otherCostId);
    if (item.otherCostId && cost) return costHint(item, cost);
    const location = snapshot.linkedLocations?.find((l) => l.id === item.locationOptionId);
    if (!item.locationOptionId || !location || !snapshot.estimateContext) return null;
    return (
      <EstimateChangedHint
        place="budget"
        item={item}
        option={location}
        context={snapshot.estimateContext}
        partnerName={snapshot.partnerName}
        readOnly={!canWrite}
      />
    );
  };
  const sheetItem = sheet?.kind === "item" ? sheet.item : null;
  const paymentsOf = (item: ItemView) => snapshot.payments.filter((p) => p.itemId === item.id);

  const money = euroList([
    totals.assigned ?? 0,
    totals.planned,
    totals.agreed,
    totals.paid,
    totals.remaining,
    ...items.flatMap((i) => [i.plannedCents, i.agreedCents ?? 0]),
    ...items.flatMap((i) => paymentsOf(i).map((p) => p.amountCents)),
  ]);
  const date = wide ? formatLongDate : formatShortDate;
  const headingId = `category-heading-${category.id}`;
  const amount = categoryAmount(snapshot.items, category.id);
  const share = totals.assigned === null ? null : shareOf(amount, totals.assigned);
  const over = totals.assigned === null ? 0 : Math.max(0, amount - totals.assigned);

  // In the column the category is an h2: what is inside it goes one level down.
  const ItemsHeading = wide ? "h3" : "h2";
  const ItemName = wide ? "h4" : "h3";

  const actions = canWrite ? (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" onClick={() => setSheet({ kind: "category" })}>
        <Pencil aria-hidden className="size-4" />
        Modifica
      </Button>
      <Button
        type="button"
        variant="ghost"
        className={cn("text-destructive", wide && "-mr-5")}
        data-testid="category-delete"
        onClick={deleteCategory}
      >
        <Trash2 aria-hidden className="size-4" />
        Elimina
      </Button>
    </div>
  ) : null;

  const rows: Figure[] = [
    {
      label: "Assegnato",
      value: totals.assigned === null ? "Non assegnato" : money(totals.assigned),
      testId: "cat-assigned",
    },
    {
      label: "Concordato",
      value: money(totals.agreed),
      testId: "cat-agreed",
      note: { text: `previsto ${money(totals.planned)}`, testId: "cat-planned" },
    },
    { label: "Pagato", value: money(totals.paid), testId: "cat-paid" },
    { label: "Ancora da pagare", value: money(totals.remaining), testId: "cat-remaining" },
  ];

  return (
    <section
      data-testid={`budget-category-${category.id}`}
      {...(wide ? { "aria-labelledby": headingId } : {})}
      className={cn("flex flex-col gap-4", wide && cn(CARD_BOX, "gap-3 px-5 py-4"))}
    >
      {wide ? (
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2
            id={headingId}
            className="text-section min-w-0 -translate-y-[3px] [overflow-wrap:anywhere]"
          >
            {category.name}
          </h2>
          {actions}
        </div>
      ) : (
        <div>
          <PageHeader
            // a long name in a 320 px header: smaller, so it does not stack on four lines
            title={<span className="max-[359px]:text-section block">{category.name}</span>}
            back={{ href: "/budget", label: "Soldi" }}
            help="/budget"
            className="mb-3 md:mb-3"
          />
          {actions}
        </div>
      )}

      <section
        aria-label="Totali della categoria"
        className={cn(
          "@container flex flex-col gap-3",
          wide ? "border-border border-b pb-4" : cn(CARD_BOX, "p-5"),
        )}
      >
        <Figures
          rows={rows}
          className="grid-cols-2 gap-x-2 @min-[480px]:grid-cols-4 lg:[&>div]:pl-2.5"
        />
        {wide || totals.assigned === null ? null : (
          <div className="flex flex-col gap-1">
            <ThinBar percent={over > 0 ? 100 : (share ?? 0)} />
            <p
              className="text-muted-foreground text-sm lining-nums tabular-nums"
              data-testid="bar-text"
            >
              {share === null ? "" : `${share}% di ${money(totals.assigned)}`}
              {over > 0 ? (
                <span className="text-destructive font-semibold">
                  {share === null ? "" : " · "}oltre di {money(over)}
                </span>
              ) : null}
              {totals.paid > 0
                ? `${share === null && over === 0 ? "" : " · "}${money(totals.paid)} pagati`
                : ""}
            </p>
          </div>
        )}
      </section>

      {/* A computer lists every notice under the total, on the left. */}
      {wide ? null : <WarningList warnings={warnings} />}

      <section aria-labelledby="items-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ItemsHeading id="items-heading" className={CARD_TITLE}>
            Voci
          </ItemsHeading>
          {canWrite ? (
            <Button
              type="button"
              variant="ghost"
              className={wide ? "-mr-5" : "-mr-2 px-2"}
              data-testid="item-add"
              onClick={() => setSheet({ kind: "item", item: null })}
            >
              <Plus aria-hidden className="size-4" />
              Aggiungi voce
            </Button>
          ) : null}
        </div>

        {items.length === 0 ? (
          <EmptyState
            title="Nessuna voce: aggiungi la prima"
            description="Una voce è una spesa di questa categoria, ad esempio «Menu per 80 persone»."
            {...(wide ? { className: "shadow-none p-4 [&_h2]:font-sans [&_h2]:text-base" } : {})}
          />
        ) : (
          <ul className={cn("flex flex-col", wide ? "" : "gap-3")}>
            {items.map((item) => {
              const supplier = item.supplierId
                ? snapshot.supplierNames?.[item.supplierId]
                : undefined;
              const itemPayments = paymentsOf(item);
              const shown = item.status === "agreed" ? (item.agreedCents ?? 0) : item.plannedCents;
              return (
                <li
                  key={item.id}
                  data-testid={`item-${item.id}`}
                  className={cn(
                    "flex flex-col gap-3",
                    wide
                      ? "border-border border-b py-4 first:pt-0 last:border-b-0 last:pb-0"
                      : cn(CARD_BOX, "p-4"),
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col">
                      <ItemName className="font-semibold [overflow-wrap:anywhere]">
                        {item.description}
                      </ItemName>
                      <p className="text-muted-foreground text-sm">
                        {STATUS_LABELS[item.status]}
                        {item.locationOptionId ? " · dalla location scelta" : ""}
                        {supplier ? (
                          <>
                            {" · fornitore "}
                            <Link
                              href={`/budget/fornitori/${item.supplierId}`}
                              // a 44 px target that does not make the line taller
                              className="text-primary focus-visible:ring-ring -my-3 inline-block rounded-md py-3 font-semibold [overflow-wrap:anywhere] underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
                            >
                              {supplier}
                            </Link>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex flex-col items-end">
                      <span className={cn(AMOUNT, "font-semibold")}>{money(shown)}</span>
                      {item.status === "planned" ? null : (
                        <span className={cn(AMOUNT, "text-muted-foreground text-sm")}>
                          previsto {money(item.plannedCents)}
                        </span>
                      )}
                    </div>
                  </div>

                  {hintFor(item)}

                  {itemPayments.length > 0 ? (
                    <ul className="border-border flex flex-col border-t" aria-label="Pagamenti">
                      {itemPayments.map((payment) => (
                        <li
                          key={payment.id}
                          data-testid={`payment-${payment.id}`}
                          className={cn(
                            "border-border grid items-center gap-x-2 border-b py-2 last:border-b-0 last:pb-0",
                            wide
                              ? "grid-cols-[minmax(0,1fr)_auto_auto]"
                              : "grid-cols-[minmax(0,1fr)_auto]",
                          )}
                        >
                          <span
                            className={cn(
                              "col-start-1 row-start-1 font-semibold lining-nums tabular-nums",
                              wide && "self-end",
                            )}
                          >
                            {KIND_LABELS[payment.kind]} · {money(payment.amountCents)}
                          </span>
                          <span
                            className={cn(
                              "col-start-1 row-start-2 text-sm",
                              wide && "self-start",
                              payment.paid ? "text-success" : "text-muted-foreground",
                            )}
                          >
                            {payment.paid ? (
                              <>
                                <Check aria-hidden className="mr-1 inline size-4" />
                                Pagato{payment.paidOn ? ` il ${date(payment.paidOn)}` : ""}
                              </>
                            ) : payment.dueDate ? (
                              `Da pagare entro il ${date(payment.dueDate)}`
                            ) : (
                              "Da pagare, senza scadenza"
                            )}
                          </span>
                          {canWrite && !payment.paid ? (
                            <Button
                              type="button"
                              variant="outline"
                              className={cn(
                                "col-start-2 justify-self-end",
                                wide ? "row-span-2 row-start-1" : "row-start-2",
                              )}
                              onClick={() => void payments.markPaid(payment)}
                            >
                              Segna pagato
                            </Button>
                          ) : null}
                          {canWrite ? (
                            <div
                              className={cn(
                                // the icon, not its 44 px target, ends under the amounts
                                "-mr-3 flex justify-end",
                                wide
                                  ? "col-start-3 row-span-2 row-start-1"
                                  : "col-start-2 row-start-1",
                              )}
                            >
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="text-foreground"
                                onClick={() => setSheet({ kind: "payment", item, payment })}
                                aria-label={`Modifica il pagamento di ${formatEuroNb(payment.amountCents)}`}
                              >
                                <Pencil aria-hidden className="size-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="text-foreground"
                                onClick={() =>
                                  void payments.remove(
                                    payment,
                                    `Il pagamento di ${formatEuroNb(payment.amountCents)}`,
                                  )
                                }
                                aria-label={`Elimina il pagamento di ${formatEuroNb(payment.amountCents)}`}
                              >
                                <Trash2 aria-hidden className="size-4" />
                              </Button>
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {canWrite ? (
                    <div className="@container">
                      <div
                        className={cn(
                          "flex flex-wrap items-center gap-x-3 gap-y-1",
                          // a last line of text buttons: their padding is already the margin
                          item.status === "agreed" ? "@max-[480px]:-mb-2.5" : "-mb-2.5",
                        )}
                      >
                        {item.status === "agreed" ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="px-4 @max-[560px]:px-3 @max-[560px]:text-sm"
                            data-testid="payment-add"
                            onClick={() => setSheet({ kind: "payment", item, payment: null })}
                          >
                            <Plus aria-hidden className="size-4" />
                            Registra un pagamento
                          </Button>
                        ) : null}
                        {/* The two go to the next line together, never one alone. */}
                        <div className="-ml-2 flex gap-x-1 @max-[290px]:[&_svg]:hidden">
                          <Button
                            type="button"
                            variant="ghost"
                            className="px-2 @max-[560px]:text-sm"
                            onClick={() => setSheet({ kind: "item", item })}
                            aria-label={`Modifica la voce «${item.description}»`}
                          >
                            <Pencil aria-hidden className="size-4" />
                            Modifica la voce
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            className="text-destructive px-2 @max-[560px]:text-sm"
                            onClick={() => void removeItem(item)}
                            aria-label={`Elimina la voce «${item.description}»`}
                          >
                            <Trash2 aria-hidden className="size-4" />
                            Elimina la voce
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {sheet?.kind === "category" ? (
        <CategorySheet
          key={category.id}
          open
          onOpenChange={close}
          category={category}
          partnerName={snapshot.partnerName}
          onStale={refresh}
        />
      ) : null}
      {sheet?.kind === "item" ? (
        <ItemSheet
          key={sheetItem?.id ?? "new"}
          open
          onOpenChange={close}
          categoryId={category.id}
          item={sheetItem}
          partnerName={snapshot.partnerName}
          onStale={refresh}
          // An agreed price is changed in the form itself, never by a notice above it.
          hint={sheetItem && sheetItem.status !== "agreed" ? hintFor(sheetItem) : null}
          {...(snapshot.supplierNames ? { supplierNames: snapshot.supplierNames } : {})}
        />
      ) : null}
      {sheet?.kind === "payment" ? (
        <PaymentSheet
          key={sheet.payment?.id ?? `new-${sheet.item.id}`}
          open
          onOpenChange={close}
          item={sheet.item}
          payment={sheet.payment}
          siblings={paymentsOf(sheet.item)}
          today={today}
          partnerName={snapshot.partnerName}
          onStale={refresh}
        />
      ) : null}
      {sheet?.kind === "move" ? (
        <MoveSheet
          open
          onOpenChange={close}
          category={category}
          itemCount={items.length}
          costCount={costCount}
          destinations={snapshot.categories.filter((c) => c.id !== category.id)}
          onConfirm={moveAndDelete}
        />
      ) : null}
      <ConfirmDialog
        request={
          confirming
            ? {
                title: `Eliminare ${category.name}?`,
                description: costsGoText(costCount),
                confirmLabel: "Elimina",
                returnFocusTo: ["Elimina"],
                onConfirm: () => void removeEmptyCategory(),
              }
            : null
        }
        onClose={() => setConfirming(false)}
      />
      {payments.dialog}
    </section>
  );
}
