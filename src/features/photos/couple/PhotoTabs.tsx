"use client";

import Link from "next/link";
import { TabsTrigger, tabsListClass, tabsTriggerClass } from "@/components/ui/tabs";
import { PageHeader } from "@/components/PageHeader";
import { cn } from "@/lib/utils";

const ITEM = "h-11 flex-1 md:flex-none";
/** Four tabs do not fit 320 px with large text: they go on two rows, nothing is pushed out (REV-8). */
export const TABS_LIST = "h-auto min-h-12 w-full flex-wrap p-0.5 md:w-fit lg:order-2";

/** "Foto" inside the tabs of Persone, Tavoli and Inviti: a tab that leads to its own page. */
export function PhotosTabLink() {
  return (
    <TabsTrigger value="photos" asChild className={ITEM}>
      <Link href="/invitati/foto">Foto</Link>
    </TabsTrigger>
  );
}

/** Title and tabs of the photos page: the same place and size as in the rest of Invitati. */
export function PhotosHeader() {
  return (
    <div className="flex flex-col gap-3 md:gap-4 lg:flex-row lg:flex-wrap lg:items-center [&>header>h1]:lg:order-1 [&>header>h1]:lg:flex-none [&>header>h1+*]:lg:ml-auto [&>header>h1~*]:lg:order-3">
      <PageHeader title="Invitati" help="/invitati/foto" className="mb-0 md:mb-0 lg:contents" />
      <nav aria-label="Sezioni" className={cn(tabsListClass, TABS_LIST)}>
        {[
          ["/invitati", "Persone"],
          ["/invitati?vista=tavoli", "Tavoli"],
          ["/invitati?vista=inviti", "Inviti"],
        ].map(([href, label]) => (
          <Link key={href} href={href!} className={cn(tabsTriggerClass, ITEM)}>
            {label}
          </Link>
        ))}
        <Link
          href="/invitati/foto"
          aria-current="page"
          data-state="active"
          className={cn(tabsTriggerClass, ITEM)}
        >
          Foto
        </Link>
      </nav>
    </div>
  );
}
