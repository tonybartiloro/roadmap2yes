"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams, useSelectedLayoutSegment } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { attempt, lostMessage, readAgain } from "@/components/lost-write";
import { PageHeader } from "@/components/PageHeader";
import { isWideNow, SideColumn } from "@/components/SideColumn";
import { useHydrated } from "@/components/use-hydrated";
import { useSteadyWide } from "@/components/use-steady-wide";
import { Button } from "@/components/ui/button";
import { TRAILS } from "@/components/trails";
import { paymentGroups } from "@/domain/budget";
import { firstToShow } from "@/domain/suppliers";
import { budgetInput, UNDO_MS } from "@/features/budget/model";
import { CARD_BOX } from "@/features/budget/parts";
import { PaymentSheet } from "@/features/budget/PaymentSheet";
import type { BudgetSnapshot, ItemView, PaymentView } from "@/features/budget/types";
import { usePaymentActions } from "@/features/budget/use-payment-actions";
import { ConfirmDialog } from "@/features/guests/RecentlyDeleted";
import type { PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import { deleteSupplierAction, restoreSupplierAction } from "./actions";
import { AssignSheet } from "./AssignSheet";
import { EditSheet } from "./EditSheet";
import { FirstVisit, offerItem, type LocationDetails } from "./FirstVisit";
import { orphanItems, supplierRows } from "./list-model";
import type { SupplierOffer } from "./offers";
import {
  ITEMS_HEADING,
  PAYMENTS_HEADING,
  SUPPLIER_HEADING,
  SupplierDetail,
  type SupplierCommands,
} from "./SupplierDetail";
import {
  Notice,
  orphanButtonId,
  OrphanItems,
  PaymentsLink,
  rowId,
  SummaryCard,
  SupplierList,
} from "./SuppliersList";
import { SupplierSheet } from "./SupplierSheet";
import type { DeletedSupplier, SupplierStart, SupplierView } from "./types";

const LIST = "/budget/fornitori";
const ADD_ID = "add-supplier";
const DETAIL_ID = "supplier-detail";
const MAX_SUPPLIERS = 100;
const NOT_RESTORED = "Non è stato possibile rimetterlo.";
/** Past the closing of a sheet or dialog, which gives the focus back to its own opener. */
const FOCUS_AFTER_MS = 100;

type PaymentStart = { kind: "balance" | "other"; amountCents: number };
type Open =
  | { kind: "add"; start: SupplierStart }
  | { kind: "edit"; supplierId: string }
  | { kind: "assign"; itemId: string; from: "detail" | "orphan" }
  | { kind: "payment"; itemId: string; paymentId: string | null; start?: PaymentStart };

export interface SuppliersData {
  /** With the suppliers' names (`withSupplierNames`). */
  readonly snapshot: BudgetSnapshot;
  readonly suppliers: readonly SupplierView[];
  readonly offers: readonly SupplierOffer[];
  readonly location: LocationDetails;
  readonly today: PlainDate;
  readonly weddingDay: PlainDate | null;
  readonly canWrite: boolean;
}

/** What `?location=` / `?costo=` ask for, only if it can still be added. */
function startFromAddress(
  params: URLSearchParams,
  { offers, snapshot, canWrite, suppliers }: SuppliersData,
): SupplierStart | null {
  const location = params.get("location");
  const cost = params.get("costo");
  const offer = offers.find(({ source }) =>
    source.kind === "location" ? source.locationOptionId === location : source.otherCostId === cost,
  );
  if (!offer || !canWrite || suppliers.length >= MAX_SUPPLIERS) return null;
  if (offerItem(offer, snapshot.items)?.supplierId) return null;
  return offer.source.kind === "location"
    ? { kind: "location", locationOptionId: offer.source.locationOptionId }
    : { kind: "cost", otherCostId: offer.source.otherCostId };
}

/**
 * The frame of `/budget/fornitori` and `/budget/fornitori/[id]`: one read, two pages. A computer
 * shows the list with one supplier beside it; a phone one page at a time. An address that names no
 * supplier shows the list, so a delete never flashes "not found".
 */
export function SuppliersShell({ children, ...data }: SuppliersData & { children?: ReactNode }) {
  const { snapshot, suppliers, today, canWrite } = data;
  const router = useRouter();
  const pathname = usePathname();
  const segment = useSelectedLayoutSegment();
  const params = useSearchParams();
  const wide = useSteadyWide();
  const hydrated = useHydrated();

  const [open, setOpen] = useState<Open | null>(() => {
    const start = startFromAddress(params, data);
    return start ? { kind: "add", start } : null;
  });
  const [deleting, setDeleting] = useState<SupplierView | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  // A layout is not read again on navigation: ask, so the partner's changes arrive.
  const seen = useRef(pathname);
  useEffect(() => {
    if (seen.current === pathname) return;
    seen.current = pathname;
    router.refresh();
  }, [pathname, router]);

  useEffect(() => {
    if (!focusId) return;
    const timer = setTimeout(() => {
      const element = document.getElementById(focusId);
      if (!element) return;
      element.focus();
      setFocusId(null);
    }, FOCUS_AFTER_MS);
    return () => clearTimeout(timer);
  }, [focusId, suppliers, snapshot, segment]);

  const rows = supplierRows(suppliers, snapshot, today);
  const groups = paymentGroups(budgetInput(snapshot), today);
  const orphans = orphanItems(snapshot);
  const named = rows.find((r) => r.supplier.id === segment) ?? null;
  // The one first shown beside the list stays while it exists: paying it must not swap the card.
  const [first, setFirst] = useState(() => firstToShow(rows)?.supplier.id ?? null);
  const stays = rows.some((r) => r.supplier.id === first);
  const kept = stays ? first : (firstToShow(rows)?.supplier.id ?? null);
  if (kept !== first) setFirst(kept);
  const shown = named ?? rows.find((r) => r.supplier.id === kept) ?? null;
  const onDetail = named !== null && !wide;

  // A phone goes back to where it left the list.
  const leftAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (segment !== null || leftAt.current === null) return;
    const top = leftAt.current;
    leftAt.current = null;
    requestAnimationFrame(() => window.scrollTo(0, top));
  }, [segment]);

  // The column has its own scroll: another supplier starts at its top.
  const column = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scroller = column.current?.parentElement;
    if (scroller) scroller.scrollTop = 0;
  }, [shown?.supplier.id]);

  const payments = usePaymentActions({ partnerName: snapshot.partnerName, today });

  const show = (next: Open) => {
    opener.current = document.activeElement as HTMLElement | null;
    setOpen(next);
  };

  function close(next: boolean) {
    if (next) return;
    setOpen(null);
    if (params.has("location") || params.has("costo")) {
      window.history.replaceState(null, "", pathname);
    }
  }

  const add = (start: SupplierStart) => show({ kind: "add", start });
  // A supplier's own page on a phone has no "Aggiungi": its card then.
  const addButton = () => document.getElementById(ADD_ID) ?? document.getElementById(DETAIL_ID);

  const paymentById = (id: string) => snapshot.payments.find((p) => p.id === id);
  const markPaid = (payment: PaymentView) => void payments.markPaid(payment);

  // A toast can outlive the page: then "Annulla" must not navigate back to it.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  /** "Annulla": `deleted` is the only copy of the contacts, so a failure keeps it on screen. */
  async function restore(deleted: DeletedSupplier) {
    const restored = await attempt(() => restoreSupplierAction(deleted));
    if (restored === "lost" || !restored.ok) {
      const description =
        restored === "lost"
          ? lostMessage(`la scheda di ${deleted.contacts.name}`)
          : restored.code === "session"
            ? "La sessione è scaduta: entrate di nuovo in un'altra scheda, poi toccate «Riprova»."
            : restored.message === NOT_RESTORED
              ? undefined
              : restored.message;
      toast.error(NOT_RESTORED, {
        ...(description ? { description } : {}),
        duration: Infinity,
        closeButton: true,
        action: { label: "Riprova", onClick: () => void restore(deleted) },
      });
      return;
    }
    const lost = deleted.itemIds.length - restored.data.relinked;
    if (lost > 0) {
      toast(
        lost === 1
          ? "È tornato; 1 voce aveva già un altro fornitore."
          : `È tornato; ${lost} voci avevano già un altro fornitore.`,
      );
    }
    if (!here.current) return;
    const { supplierId } = restored.data;
    if (isWideNow()) router.replace(`${LIST}/${supplierId}`, { scroll: false });
    setFocusId(rowId(supplierId));
  }

  async function remove(supplier: SupplierView) {
    const at = rows.findIndex((r) => r.supplier.id === supplier.id);
    const neighbour = (rows[at + 1] ?? rows[at - 1])?.supplier.id;
    const result = await attempt(() =>
      deleteSupplierAction({ supplierId: supplier.id, version: supplier.version }),
    );
    if (result === "lost") {
      toast.error(lostMessage(`l'eliminazione di ${supplier.name}`));
      readAgain(() => router.refresh());
      return;
    }
    if (!result.ok) {
      toast.error(result.message);
      router.refresh();
      return;
    }
    const deleted = result.data;
    router.replace(wide && neighbour ? `${LIST}/${neighbour}` : LIST, { scroll: false });
    setFocusId(neighbour ? rowId(neighbour) : ADD_ID);
    toast(`«${supplier.name}» eliminato.`, {
      duration: UNDO_MS,
      action: { label: "Annulla", onClick: () => restore(deleted) },
    });
  }

  function assigned(item: ItemView, from: "detail" | "orphan") {
    if (from === "detail") {
      const staying = snapshot.items.some(
        (i) => i.id !== item.id && i.supplierId === item.supplierId,
      );
      setFocusId(staying ? ITEMS_HEADING : DETAIL_ID);
      return;
    }
    const at = orphans.findIndex((i) => i.id === item.id);
    const neighbour = orphans[at + 1] ?? orphans[at - 1];
    setFocusId(neighbour ? orphanButtonId(neighbour.id) : ADD_ID);
  }

  const commands: SupplierCommands = {
    onPaid: markPaid,
    onEditPayment: (payment) =>
      show({ kind: "payment", itemId: payment.itemId, paymentId: payment.id }),
    onAddPayment: (item, start) =>
      show({
        kind: "payment",
        itemId: item.id,
        paymentId: null,
        ...(start ? { start } : {}),
      }),
    onAddPrice: (item) => {
      if (shown) add({ kind: "price", supplierId: shown.supplier.id, itemId: item?.id ?? null });
    },
    onAssign: (item) => show({ kind: "assign", itemId: item.id, from: "detail" }),
    onEdit: () => {
      if (shown) show({ kind: "edit", supplierId: shown.supplier.id });
    },
    onDelete: () => {
      if (shown) setDeleting(shown.supplier);
    },
  };

  const full = suppliers.length >= MAX_SUPPLIERS;
  const orphanList = (items: readonly ItemView[]) => (
    <OrphanItems
      items={items}
      categories={snapshot.categories}
      onAssign={canWrite ? (itemId) => show({ kind: "assign", itemId, from: "orphan" }) : undefined}
    />
  );

  const detail = (row: NonNullable<typeof shown>, inColumn: boolean) => (
    <div id={DETAIL_ID} tabIndex={-1}>
      <SupplierDetail
        row={row}
        snapshot={snapshot}
        today={today}
        canWrite={canWrite}
        wide={inColumn}
        commands={commands}
      />
    </div>
  );

  let body: ReactNode;
  if (onDetail) {
    body = <section className={cn(CARD_BOX, "p-4")}>{detail(named, false)}</section>;
  } else if (rows.length === 0) {
    // The offers already say their items: those are not listed a second time.
    const unoffered = orphans.filter(
      (item) => !data.offers.some((offer) => offerItem(offer, [item])),
    );
    body = canWrite ? (
      <FirstVisit offers={data.offers} snapshot={snapshot} details={data.location} onAdd={add}>
        {orphanList(unoffered)}
      </FirstVisit>
    ) : (
      <div className="flex flex-col gap-4">
        <EmptyState title="Nessun fornitore ancora." />
        {orphanList(orphans)}
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start xl:grid-cols-[minmax(0,1fr)_380px] min-[90rem]:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex min-w-0 flex-col gap-4">
          <SummaryCard totals={groups.totals} />
          <Notice
            allPaid={
              groups.totals.remaining === 0 &&
              groups.totals.agreed > 0 &&
              groups.uncovered.length === 0 &&
              rows.every((r) => r.figures.left === 0)
            }
            late={groups.late}
            onPaid={
              canWrite
                ? (id) => {
                    const payment = paymentById(id);
                    if (payment) markPaid(payment);
                  }
                : undefined
            }
          />
          <SupplierList
            rows={rows}
            today={today}
            selectedId={wide ? (shown?.supplier.id ?? null) : null}
          />
          {orphanList(orphans)}
          <PaymentsLink />
        </div>
        <SideColumn labelledBy={SUPPLIER_HEADING} className={cn(CARD_BOX, "p-5")}>
          <div ref={column} data-motion-column="">
            {shown ? detail(shown, true) : null}
          </div>
        </SideColumn>
      </div>
    );
  }

  const item = open && "itemId" in open ? snapshot.items.find((i) => i.id === open.itemId) : null;
  const editing =
    open?.kind === "edit" ? suppliers.find((s) => s.id === open.supplierId) : undefined;

  return (
    <div
      data-wide
      // Before hydration a computer would see the phone's page of one supplier.
      className={cn("flex flex-col", segment !== null && !hydrated && "lg:invisible")}
      onClickCapture={(event) => {
        const link = (event.target as Element).closest(`a[href^="${LIST}/"]`);
        if (link && segment === null && !isWideNow()) leftAt.current = window.scrollY;
      }}
    >
      <PageHeader
        title={onDetail ? named.supplier.name : "Fornitori"}
        trail={TRAILS[onDetail ? "/budget/fornitori/[id]" : "/budget/fornitori"]}
        help="/budget"
        action={
          canWrite && !onDetail ? (
            <Button
              id={ADD_ID}
              type="button"
              size="icon"
              aria-label="Aggiungi un fornitore"
              disabled={full}
              onClick={() => add({ kind: "blank", categoryId: null })}
              className="md:w-auto md:px-[18px]"
            >
              <Plus aria-hidden className="size-6! md:size-5!" />
              <span className="hidden md:inline">Aggiungi un fornitore</span>
            </Button>
          ) : undefined
        }
      />
      {canWrite && full && !onDetail ? (
        <p className="text-muted-foreground -mt-2 mb-4 text-right text-sm">
          Hai raggiunto i {MAX_SUPPLIERS} fornitori.
        </p>
      ) : null}
      {body}
      {children}

      {open?.kind === "add" ? (
        <SupplierSheet
          open
          start={open.start}
          data={{
            categories: snapshot.categories,
            items: snapshot.items,
            payments: snapshot.payments,
            suppliers,
            offers: data.offers,
            today,
            weddingDay: data.weddingDay,
          }}
          onOpenChange={close}
          fallbackFocus={addButton}
          onSaved={({ supplierId }) => {
            if (open.start.kind !== "price" && isWideNow()) {
              router.replace(`${LIST}/${supplierId}`, { scroll: false });
            }
          }}
        />
      ) : null}
      {editing ? (
        <EditSheet
          open
          supplier={editing}
          partnerName={snapshot.partnerName}
          onOpenChange={close}
        />
      ) : null}
      {open?.kind === "assign" && item ? (
        <AssignSheet
          open
          item={item}
          suppliers={suppliers}
          categories={snapshot.categories}
          items={snapshot.items}
          payments={snapshot.payments}
          today={today}
          partnerName={snapshot.partnerName}
          onOpenChange={close}
          fallbackFocus={addButton}
          onAddNew={() => setOpen({ kind: "add", start: { kind: "item", itemId: item.id } })}
          onAssigned={() => assigned(item, open.from)}
        />
      ) : null}
      {open?.kind === "payment" && item ? (
        <PaymentSheet
          open
          item={item}
          payment={open.paymentId ? (paymentById(open.paymentId) ?? null) : null}
          siblings={snapshot.payments.filter((p) => p.itemId === item.id)}
          today={today}
          partnerName={snapshot.partnerName}
          {...(open.start ? { start: open.start } : {})}
          onStale={() => router.refresh()}
          onOpenChange={(next) => {
            close(next);
            // No trigger of its own: back to what opened it, if the save left it there.
            if (!next) {
              setTimeout(() => {
                const back = opener.current;
                if (back?.isConnected) back.focus();
                else document.getElementById(PAYMENTS_HEADING)?.focus();
              }, 0);
            }
          }}
        />
      ) : null}
      {payments.dialog}
      <ConfirmDialog
        request={
          deleting
            ? {
                title: `Eliminare «${deleting.name}»?`,
                description:
                  "I contatti si cancellano per sempre. Le voci e i pagamenti restano in Soldi.",
                confirmLabel: "Elimina",
                onConfirm: () => void remove(deleting),
              }
            : null
        }
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
