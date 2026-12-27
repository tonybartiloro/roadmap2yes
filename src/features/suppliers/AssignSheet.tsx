"use client";

import { useEffect, useEffectEvent, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { attempt, lostMessage, readAgain } from "@/components/lost-write";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { supplierFigures } from "@/domain/suppliers";
import { updateItemSupplierAction } from "@/features/budget/actions";
import { SUPPLIER_LINK_FIELD_LABELS } from "@/features/budget/field-labels";
import { useAsOpened } from "@/components/use-as-opened";
import { useConflict } from "@/features/budget/use-conflict";
import type { ItemView, PaymentView, VersionedResult } from "@/features/budget/types";
import type { PlainDate } from "@/lib/dates/plain-date";
import { formatEuroNb } from "@/lib/money";
import {
  SheetAlert,
  SheetButtons,
  SheetForm,
  SheetFrame,
  type SheetFrameProps,
} from "./SheetFrame";
import type { SupplierView } from "./types";

/** Radio value of "Nessun fornitore": never an id. */
const NONE = "none";
const GONE: ReadonlySet<string> = new Set(["not_found", "supplier_gone"]);

export type AssignSheetProps = SheetFrameProps & {
  /** An item with a supplier gives "Cambia fornitore", one without "Dai un fornitore". */
  item: ItemView;
  suppliers: readonly SupplierView[];
  categories: readonly { readonly id: string; readonly name: string }[];
  items: readonly ItemView[];
  payments: readonly PaymentView[];
  today: PlainDate;
  partnerName: string;
  /** "Aggiungi un fornitore nuovo" (at once with no supplier): open `SupplierSheet` on this item. */
  onAddNew: () => void;
  onAssigned?: (supplierId: string | null) => void;
};

export function AssignSheet(props: AssignSheetProps) {
  const [pending, setPending] = useState(false);
  const { open, item, suppliers } = props;
  const nobody = suppliers.length === 0 && !item.supplierId;
  const addNew = useEffectEvent(() => props.onAddNew());

  useEffect(() => {
    if (open && nobody) addNew();
  }, [open, nobody]);

  const amount = item.status === "agreed" ? (item.agreedCents ?? 0) : item.plannedCents;
  return (
    <SheetFrame
      open={open && !nobody}
      onOpenChange={props.onOpenChange}
      fallbackFocus={props.fallbackFocus}
      title={item.supplierId ? "Cambia fornitore" : "Dai un fornitore"}
      description={`${item.description} · ${formatEuroNb(amount)}`}
      pending={pending}
    >
      <Body {...props} pending={pending} setPending={setPending} />
    </SheetFrame>
  );
}

function Body({
  item: live,
  suppliers,
  categories,
  items,
  payments,
  today,
  partnerName,
  onOpenChange,
  onAddNew,
  onAssigned,
  pending,
  setPending,
}: AssignSheetProps & { pending: boolean; setPending: (pending: boolean) => void }) {
  const router = useRouter();
  const id = useId();
  const [item, follow] = useAsOpened(live);
  const [chosen, setChosen] = useState(item.supplierId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const nameOf = (supplierId: unknown) =>
    supplierId
      ? (suppliers.find((s) => s.id === supplierId)?.name ?? "Un altro fornitore")
      : "Nessun fornitore";

  function finish(result: VersionedResult, supplierId: string | null) {
    if (!result.ok) {
      setFormError(result.message);
      // The message says the page was read again, and a deleted supplier must leave the list.
      if ("code" in result && GONE.has(result.code)) router.refresh();
      return;
    }
    toast(supplierId ? "Fornitore cambiato." : `«${item.description}» ora è senza fornitore.`);
    onOpenChange(false);
    onAssigned?.(supplierId);
  }

  const conflict = useConflict({
    labels: SUPPLIER_LINK_FIELD_LABELS,
    formatValue: (_field, value) => nameOf(value),
    partnerName,
    onResolved: (result) => finish(result, chosen === NONE ? null : chosen),
    onCancel: () => {
      onOpenChange(false);
      router.refresh();
    },
  });

  async function submit() {
    setFormError(null);
    if (chosen === "") {
      setError("Scegliete un fornitore.");
      return;
    }
    setError(null);
    const supplierId = chosen === NONE ? null : chosen;
    if (supplierId === (item.supplierId ?? null)) {
      onOpenChange(false);
      return;
    }
    const send = async (version: number): Promise<VersionedResult> => {
      const sent = await attempt(() =>
        updateItemSupplierAction({ itemId: item.id, version, supplierId }),
      );
      if (sent !== "lost") return sent;
      readAgain(() => router.refresh());
      const what = `la scelta del fornitore di «${item.description}»`;
      return { ok: false, code: "unreachable", message: lostMessage(what) };
    };
    follow();
    setPending(true);
    const result = await send(item.version);
    setPending(false);
    if (conflict.handle(result, { supplierId }, send)) return;
    finish(result, supplierId);
  }

  const options = [
    ...(item.supplierId ? [{ value: NONE, name: "Nessun fornitore", detail: "" }] : []),
    ...suppliers.map((supplier) => {
      const { categoryId } = supplierFigures(supplier.id, items, payments, today);
      return {
        value: supplier.id,
        name: supplier.name,
        detail: categories.find((c) => c.id === categoryId)?.name ?? "",
      };
    }),
  ];

  return (
    <>
      <SheetForm
        onSubmit={() => void submit()}
        footer={
          <>
            {error ? <SheetAlert>{error}</SheetAlert> : null}
            {formError ? <SheetAlert>{formError}</SheetAlert> : null}
            <SheetButtons label="Salva" pending={pending} onCancel={() => onOpenChange(false)} />
          </>
        }
      >
        <RadioGroup
          aria-label="Fornitore"
          value={chosen}
          onValueChange={setChosen}
          className="gap-0"
        >
          {options.map((option) => (
            <label
              key={option.value}
              htmlFor={`${id}-${option.value}`}
              className="border-border flex min-h-14 items-center gap-3 border-b py-2"
            >
              <RadioGroupItem id={`${id}-${option.value}`} value={option.value} />
              <span className="min-w-0">
                <span className="block font-semibold break-words">{option.name}</span>
                {option.detail ? (
                  <span className="text-muted-foreground block text-sm">{option.detail}</span>
                ) : null}
              </span>
            </label>
          ))}
        </RadioGroup>
        <Button type="button" variant="ghost" className="self-start" onClick={onAddNew}>
          <Plus aria-hidden className="size-5" />
          Aggiungi un fornitore nuovo
        </Button>
      </SheetForm>
      {conflict.dialog}
    </>
  );
}
