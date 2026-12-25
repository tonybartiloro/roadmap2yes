"use client";

import { useRef, type FormEvent, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export interface SheetFrameProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where the focus goes when what opened the sheet is no longer there (e.g. opened from an address). */
  fallbackFocus?: (() => HTMLElement | null) | undefined;
}

/**
 * The sheets are opened by state, with no Radix trigger: without this the focus is lost on close.
 */
function useReturnFocus(fallback?: () => HTMLElement | null) {
  const opener: RefObject<HTMLElement | null> = useRef(null);
  return {
    onOpenAutoFocus: () => {
      opener.current = document.activeElement as HTMLElement | null;
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      const back = opener.current;
      if (back && back !== document.body && back.isConnected) back.focus();
      else fallback?.()?.focus();
    },
  };
}

/** A bottom sheet (centred on a computer) whose fields scroll above a footer that stays. */
export function SheetFrame({
  open,
  onOpenChange,
  fallbackFocus,
  title,
  description,
  pending,
  children,
}: SheetFrameProps & {
  title: string;
  description?: ReactNode;
  /** A save is running: the sheet cannot be closed. */
  pending: boolean;
  children: ReactNode;
}) {
  const focus = useReturnFocus(fallbackFocus);
  return (
    <Sheet open={open} onOpenChange={(next) => (pending ? undefined : onOpenChange(next))}>
      <SheetContent
        side="bottom"
        className="max-h-[92dvh] gap-0 overflow-hidden p-0 md:mx-auto md:max-w-[560px]"
        {...(description ? {} : { "aria-describedby": undefined })}
        {...focus}
      >
        <SheetHeader className="px-6 pt-5 pr-16 pb-3">
          <SheetTitle>{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}

export function SheetForm({
  onSubmit,
  footer,
  children,
}: {
  onSubmit: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 pt-1 pb-4">{children}</div>
      <div className="border-border flex shrink-0 flex-col gap-2.5 border-t px-6 pt-3 pb-4">
        {footer}
      </div>
    </form>
  );
}

export function SheetButtons({
  label,
  pending,
  onCancel,
}: {
  label: string;
  pending: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
      <Button type="submit" disabled={pending}>
        {pending ? "Un attimo…" : label}
      </Button>
      <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
        Annulla
      </Button>
    </div>
  );
}

export function SheetAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-destructive text-base">
      {children}
    </p>
  );
}
