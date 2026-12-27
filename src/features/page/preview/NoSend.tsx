"use client";

import type { ReactNode } from "react";
import { toast } from "sonner";

/** Stops every form of the preview before it is sent. */
export function NoSend({ children }: { children: ReactNode }) {
  return (
    <div
      onSubmitCapture={(event) => {
        event.preventDefault();
        event.stopPropagation();
        toast("È un'anteprima: non viene inviato nulla.");
      }}
    >
      {children}
    </div>
  );
}
