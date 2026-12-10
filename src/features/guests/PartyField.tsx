"use client";

import { useId } from "react";

/** The words of the sign, shared by the form, "Nuovo gruppo", the bulk sheet and the filter. */
export const PARTY_HINT = "Chi viene solo al party non ha posto a tavola.";

/**
 * "Viene a": two segments, "Tutto" and "Solo al party" (a `fieldset` with a `legend`, arrow keys move
 * between the radios). Same look as "Tipo" in the person form. `hintId` is the paragraph that says
 * what the sign means (rendered by the caller, so it can sit where the table field would be).
 */
export function PartyField({
  value,
  onChange,
  hintId,
  legend = "Viene a",
}: {
  /** true = "Solo al party". */
  value: boolean;
  onChange: (value: boolean) => void;
  hintId?: string;
  legend?: string;
}) {
  const name = useId();
  const options = [
    { party: false, label: "Tutto" },
    { party: true, label: "Solo al party" },
  ];
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-base leading-6 font-semibold">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((option) => (
          <label
            key={option.label}
            className="border-input has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:checked]:border-primary has-[:focus-visible]:ring-ring flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-2 text-center text-base has-[:focus-visible]:ring-2"
          >
            <input
              type="radio"
              name={name}
              value={option.label}
              checked={value === option.party}
              onChange={() => onChange(option.party)}
              {...(hintId ? { "aria-describedby": hintId } : {})}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
