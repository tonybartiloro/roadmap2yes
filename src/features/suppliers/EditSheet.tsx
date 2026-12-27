"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { attempt, lostMessage, readAgain } from "@/components/lost-write";
import { Input } from "@/components/ui/input";
import { useAsOpened } from "@/components/use-as-opened";
import { useConflict } from "@/features/budget/use-conflict";
import type { VersionedResult } from "@/features/budget/types";
import { Field } from "@/features/decisions/form-bits";
import { updateSupplierAction } from "./actions";
import { ContactFields } from "./ContactFields";
import { formatSupplierValue, SUPPLIER_FIELD_LABELS } from "./field-labels";
import { parseSupplierContacts, SUPPLIER_LIMITS } from "./model";
import {
  SheetAlert,
  SheetButtons,
  SheetForm,
  SheetFrame,
  type SheetFrameProps,
} from "./SheetFrame";
import type { SupplierContacts, SupplierFormErrors, SupplierView } from "./types";

const CONTACT_FIELDS = Object.keys(SUPPLIER_FIELD_LABELS) as (keyof SupplierContacts)[];

function toValues(supplier: SupplierView): Record<keyof SupplierContacts, string> {
  return {
    name: supplier.name,
    phone: supplier.phone ?? "",
    email: supplier.email ?? "",
    contactName: supplier.contactName ?? "",
    site: supplier.site ?? "",
    notes: supplier.notes ?? "",
  };
}

export type EditSheetProps = SheetFrameProps & {
  supplier: SupplierView;
  partnerName: string;
  onSaved?: () => void;
};

/** "Modifica il fornitore": name and contacts only, no money. */
export function EditSheet(props: EditSheetProps) {
  const [pending, setPending] = useState(false);
  return (
    <SheetFrame
      open={props.open}
      onOpenChange={props.onOpenChange}
      fallbackFocus={props.fallbackFocus}
      title="Modifica il fornitore"
      pending={pending}
    >
      <Body {...props} pending={pending} setPending={setPending} />
    </SheetFrame>
  );
}

function Body({
  supplier: live,
  partnerName,
  onOpenChange,
  onSaved,
  pending,
  setPending,
}: EditSheetProps & { pending: boolean; setPending: (pending: boolean) => void }) {
  const router = useRouter();
  const [supplier, follow] = useAsOpened(live);
  const [values, setValues] = useState(() => toValues(supplier));
  const [errors, setErrors] = useState<SupplierFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const change = (field: keyof SupplierContacts, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  function finish(result: VersionedResult) {
    if (!result.ok) {
      setFormError(result.message);
      return;
    }
    onOpenChange(false);
    onSaved?.();
  }

  const conflict = useConflict({
    labels: SUPPLIER_FIELD_LABELS,
    formatValue: formatSupplierValue,
    partnerName,
    onResolved: finish,
    onCancel: () => {
      onOpenChange(false);
      router.refresh();
    },
  });

  async function submit() {
    setFormError(null);
    const parsed = parseSupplierContacts(values);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    const { contacts } = parsed;
    if (CONTACT_FIELDS.every((field) => contacts[field] === supplier[field])) {
      onOpenChange(false);
      return;
    }
    // Also "Salva comunque" goes through here: no answer is a failure like the others.
    const send = async (version: number): Promise<VersionedResult> => {
      const sent = await attempt(() =>
        updateSupplierAction({ supplierId: supplier.id, version, contacts }),
      );
      if (sent !== "lost") return sent;
      readAgain(() => router.refresh());
      return {
        ok: false,
        code: "unreachable",
        message: lostMessage(`la scheda di ${contacts.name}`),
      };
    };
    follow();
    setPending(true);
    const result = await send(supplier.version);
    setPending(false);
    if (conflict.handle(result, { ...contacts }, send)) return;
    finish(result);
  }

  return (
    <>
      <SheetForm
        onSubmit={() => void submit()}
        footer={
          <>
            {Object.keys(errors).length > 0 ? (
              <SheetAlert>
                Controlla i campi segnati: ce n&apos;è almeno uno da sistemare.
              </SheetAlert>
            ) : null}
            {formError ? <SheetAlert>{formError}</SheetAlert> : null}
            <SheetButtons label="Salva" pending={pending} onCancel={() => onOpenChange(false)} />
          </>
        }
      >
        <Field label="Nome" error={errors.name}>
          {(control) => (
            <Input
              {...control}
              required
              aria-required="true"
              autoComplete="off"
              maxLength={SUPPLIER_LIMITS.name}
              value={values.name}
              onChange={(event) => change("name", event.target.value)}
            />
          )}
        </Field>
        <ContactFields values={values} errors={errors} onChange={change} />
        <p className="text-muted-foreground text-sm">
          Prezzo e pagamenti si cambiano dai pagamenti e da Vedi in Soldi.
        </p>
      </SheetForm>
      {conflict.dialog}
    </>
  );
}
