"use client";

import type { ReactNode } from "react";
import { toast } from "sonner";

/**
 * Stops the forms of a page that must send nothing (preview, test page) and says so. `only` = stop the forms
 * inside that selector and leave the others. A link to `#prova…` has nowhere to go: it says the same.
 */
export function NoSend({
  children,
  message = "È un'anteprima: non viene inviato nulla.",
  only,
}: {
  children: ReactNode;
  message?: string;
  only?: string;
}) {
  return (
    <div
      onSubmitCapture={(event) => {
        if (only && !(event.target as Element).closest(only)) return;
        event.preventDefault();
        event.stopPropagation();
        toast(message);
      }}
      onClickCapture={(event) => {
        if (!(event.target as Element).closest('a[href^="#prova"]')) return;
        event.preventDefault();
        toast(message);
      }}
    >
      {children}
    </div>
  );
}
