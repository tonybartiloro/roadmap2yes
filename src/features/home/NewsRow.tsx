"use client";

import Link from "next/link";
import { useState } from "react";
import { Bell } from "lucide-react";
import { formatShortDate } from "@/components/format";
import { NoticeRow } from "@/components/NoticeRow";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { NewsItem } from "@/domain/news";
import { todayInRome } from "@/lib/dates/plain-date";

/**
 * "Novità dall'ultimo accesso": one row with how many there are, the list in a sheet. With none it
 * says so (AC41), on the phone only: on a computer there is nothing to open.
 */
export function NewsRow({ items, className }: { items: readonly NewsItem[]; className?: string }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) {
    return (
      <NoticeRow
        className={`${className ?? ""} lg:hidden`}
        icon={<Bell />}
        title="Nessuna novità dall'ultima volta."
      />
    );
  }
  return (
    <>
      <NoticeRow
        {...(className ? { className } : {})}
        icon={<Bell />}
        title={`${items.length} novità`}
        detail={items[0]!.text}
        onClick={() => setOpen(true)}
      />
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="md:mx-auto md:max-w-lg" aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>Novità dall&apos;ultimo accesso</SheetTitle>
          </SheetHeader>
          <ul className="flex flex-col">
            {items.map((item) => (
              <li
                key={item.id}
                className="border-border flex flex-col border-b py-3 last:border-b-0"
              >
                <span className="[overflow-wrap:anywhere]">
                  {item.text}
                  {item.href ? (
                    <>
                      {" "}
                      <Link href={item.href} className="text-primary underline underline-offset-4">
                        Apri
                      </Link>
                    </>
                  ) : null}
                </span>
                <span className="text-muted-foreground text-sm">
                  {formatShortDate(todayInRome(new Date(item.at)))}
                </span>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </>
  );
}
