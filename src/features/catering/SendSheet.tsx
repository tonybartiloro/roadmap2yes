"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Copy, Download, Send } from "lucide-react";
import { plural } from "@/components/format";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cateringText, type CateringSheet, type SheetHead } from "@/domain/catering";
import {
  answerInTime,
  canShareVideo as canShareFile,
  copyInTap,
  openShare,
} from "@/features/invites/files/share";
import { cateringPdf, downloadFile, facesOf } from "./pdf";

export function warningText(sensitive: number): string {
  return sensitive === 0
    ? "Non ci sono diete né allergie indicate. Mandatelo solo a chi cucina."
    : `Contiene le diete e le allergie di ${plural(sensitive, "persona", "persone")}. Mandatelo solo a chi cucina.`;
}

type Ready = { file: File; canShare: boolean } | "making" | "failed";

/** The body is mounted only while the sheet is open: the PDF is made then, and forgotten on closing. */
function SendBody({ head, sheet }: { head: SheetHead; sheet: CateringSheet }) {
  const [ready, setReady] = useState<Ready>("making");
  const [attempt, setAttempt] = useState(0);
  const [said, setSaid] = useState("");
  const sharing = useRef(false);

  // The file is made before the tap: a phone refuses a share that comes late.
  useEffect(() => {
    let gone = false;
    cateringPdf(
      head,
      sheet,
      facesOf(document.querySelector('[data-testid="catering-sheet"]')),
    ).then(
      (file) => !gone && setReady({ file, canShare: canShareFile(file) }),
      () => !gone && setReady("failed"),
    );
    return () => {
      gone = true;
    };
    // the options cannot change while the sheet is open: once, and again only on "Riprova"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const send = async (file: File) => {
    if (sharing.current) return;
    sharing.current = true;
    setSaid("");
    const outcome = await answerInTime(openShare({ files: [file] }));
    sharing.current = false;
    if (outcome === "failed") {
      setSaid("Non è partito. Riprovate, oppure scaricate il PDF.");
      setReady({ file, canShare: false });
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {ready === "failed" ? (
        <>
          <p role="alert" className="text-base">
            Non riesco a preparare il PDF.
          </p>
          <Button
            type="button"
            onClick={() => {
              setReady("making");
              setAttempt((n) => n + 1);
            }}
          >
            Riprova
          </Button>
        </>
      ) : ready === "making" ? (
        <Button type="button" disabled>
          Preparo il PDF...
        </Button>
      ) : ready.canShare ? (
        <Button type="button" onClick={() => void send(ready.file)}>
          <Send aria-hidden />
          Manda il PDF
        </Button>
      ) : (
        <Button
          type="button"
          onClick={() => {
            downloadFile(ready.file);
            setSaid("PDF scaricato");
          }}
        >
          <Download aria-hidden />
          Scarica il PDF
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        onClick={() =>
          setSaid(
            copyInTap(cateringText(head, sheet))
              ? "Testo copiato"
              : "Non riesco a copiare il testo.",
          )
        }
      >
        <Copy aria-hidden />
        Copia il testo
      </Button>
      <p role="status" className="min-h-6 text-center text-base">
        {said}
      </p>
    </div>
  );
}

export function SendSheet({
  open,
  onOpenChange,
  openerRef,
  head,
  sheet,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "Manda": there is no trigger inside the sheet, so the focus is given back by hand. */
  openerRef: RefObject<HTMLButtonElement | null>;
  head: SheetHead;
  sheet: CateringSheet;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="mx-auto max-w-lg print:hidden"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          openerRef.current?.focus();
        }}
      >
        <SheetHeader>
          <SheetTitle>Manda il foglio</SheetTitle>
          <SheetDescription>{warningText(sheet.sensitive)}</SheetDescription>
        </SheetHeader>
        {open ? <SendBody head={head} sheet={sheet} /> : null}
      </SheetContent>
    </Sheet>
  );
}
