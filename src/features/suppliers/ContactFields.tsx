"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field, Textarea } from "@/features/decisions/form-bits";
import { cn } from "@/lib/utils";
import { SUPPLIER_LIMITS } from "./model";
import type { SupplierFormErrors, SupplierFormValues } from "./types";

export type ContactKey = "phone" | "email" | "site" | "contactName" | "notes";

/**
 * Phone and email, then site, contact person and notes: folded when adding (`foldMore`), open when
 * editing. A folded field with an error is never hidden.
 */
export function ContactFields({
  values,
  errors,
  onChange,
  foldMore = false,
  siteHint,
}: {
  values: Pick<SupplierFormValues, ContactKey>;
  errors: SupplierFormErrors;
  onChange: (field: ContactKey, value: string) => void;
  foldMore?: boolean;
  /** Where a site already written comes from. */
  siteHint?: string | undefined;
}) {
  // A site already written is there to be seen.
  const [unfolded, setUnfolded] = useState(values.site !== "");
  const moreId = useId();
  const showMore =
    !foldMore || unfolded || Boolean(errors.site || errors.contactName || errors.notes);

  return (
    <>
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
        <Field label="Telefono" error={errors.phone}>
          {(control) => (
            <Input
              {...control}
              type="tel"
              autoComplete="off"
              maxLength={20}
              value={values.phone}
              onChange={(event) => onChange("phone", event.target.value)}
            />
          )}
        </Field>
        <Field label="Email" error={errors.email}>
          {(control) => (
            <Input
              {...control}
              type="email"
              autoComplete="off"
              maxLength={254}
              value={values.email}
              onChange={(event) => onChange("email", event.target.value)}
            />
          )}
        </Field>
      </div>

      {foldMore ? (
        <button
          type="button"
          aria-expanded={showMore}
          aria-controls={moreId}
          onClick={() => setUnfolded(!showMore)}
          className="text-primary focus-visible:ring-ring flex min-h-11 items-center justify-between gap-2 rounded-md text-left font-semibold focus-visible:ring-2 focus-visible:outline-none"
        >
          Sito, referente e note
          <ChevronDown aria-hidden className={cn("size-5 shrink-0", showMore && "rotate-180")} />
        </button>
      ) : null}

      <div
        id={moreId}
        hidden={!showMore}
        className={cn("flex flex-col gap-4", !showMore && "hidden")}
      >
        <Field label="Sito" error={errors.site} hint={siteHint}>
          {(control) => (
            <Input
              {...control}
              type="url"
              autoComplete="off"
              maxLength={SUPPLIER_LIMITS.site}
              value={values.site}
              onChange={(event) => onChange("site", event.target.value)}
            />
          )}
        </Field>
        <Field label="Persona di riferimento" error={errors.contactName}>
          {(control) => (
            <Input
              {...control}
              autoComplete="off"
              maxLength={SUPPLIER_LIMITS.contactName}
              value={values.contactName}
              onChange={(event) => onChange("contactName", event.target.value)}
            />
          )}
        </Field>
        <Field label="Note" error={errors.notes}>
          {(control) => (
            <Textarea
              {...control}
              maxLength={SUPPLIER_LIMITS.notes}
              value={values.notes}
              onChange={(event) => onChange("notes", event.target.value)}
            />
          )}
        </Field>
      </div>
    </>
  );
}
