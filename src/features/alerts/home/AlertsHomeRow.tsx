"use client";

import { useEffect, useState } from "react";
import { BellRing, X } from "lucide-react";
import { NoticeRow } from "@/components/NoticeRow";
import { useLocalFlag } from "@/features/home/local-flag";
import { possibility } from "../device";
import { readBrowser } from "../subscription";

const DISMISSED = "r2y-avvisi-riga-chiusa";

/** "Volete sapere subito chi risponde?": only where it can be done, closed for good with the cross. */
export function AlertsHomeRow({ className }: { className?: string }) {
  const [dismissed, setDismissed] = useLocalFlag(DISMISSED);
  const [possible, setPossible] = useState(false);
  useEffect(() => {
    void (async () => {
      const can = possibility(readBrowser());
      setPossible(can === "available" || can === "install");
    })();
  }, []);
  if (!possible || dismissed) return null;
  return (
    <div className={`relative ${className ?? ""}`}>
      <NoticeRow
        className="pr-16 max-[359px]:[&>svg]:hidden"
        icon={<BellRing />}
        title="Volete sapere subito chi risponde?"
        detail="Un avviso sul telefono quando un invitato risponde"
        href="/altro/avvisi"
        actionLabel=""
      />
      <button
        type="button"
        aria-label="Chiudi: non mostrare più"
        onClick={() => setDismissed(true)}
        className="text-muted-foreground hover:bg-muted focus-visible:ring-ring absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-full focus-visible:ring-2 focus-visible:outline-none"
      >
        <X aria-hidden className="size-5" />
      </button>
    </div>
  );
}
