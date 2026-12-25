"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CARD } from "@/features/photos/couple/model";
import { QrImage, saveQr } from "@/features/photos/settings/QrImage";
import type { HomePhotos } from "./data";

/** "Foto degli ospiti" in the Home: how many, the latest ones, the page and the QR. */
export function PhotosCard({ card }: { card: NonNullable<HomePhotos["card"]> }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="Foto degli ospiti" className={`${CARD} flex min-w-0 flex-col gap-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-display text-2xl font-semibold">Foto degli ospiti</h2>
        <p className="text-muted-foreground text-sm">{card.count}</p>
      </div>
      {card.thumbs.length > 0 ? (
        <ul aria-hidden className="grid grid-cols-4 gap-2">
          {card.thumbs.map((src) => (
            <li key={src} className="bg-muted aspect-[3/4] overflow-hidden rounded-md">
              {/* signed, short-lived address of our own route: not for the image optimiser */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="size-full object-cover" />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2.5">
        <Button asChild className="flex-1 basis-40">
          <Link href="/invitati/foto">Guarda le foto</Link>
        </Button>
        {card.qr ? (
          <Button
            type="button"
            variant="outline"
            className="flex-1 basis-40"
            onClick={() => setOpen(true)}
          >
            <QrCode aria-hidden />
            Mostra il QR
          </Button>
        ) : null}
      </div>
      {card.qr ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent aria-describedby={undefined} className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Il QR degli ospiti</DialogTitle>
            </DialogHeader>
            <div className="flex flex-col items-center gap-4">
              <QrImage text={card.qr.url} label="Il QR che gli ospiti inquadrano" />
              <Button
                type="button"
                className="w-full"
                onClick={() => saveQr(card.qr!.url, "qr-foto-ospiti.png")}
              >
                <Download aria-hidden />
                Salva come immagine
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  );
}
