import { CloudAlert, Download } from "lucide-react";
import { NoticeRow } from "@/components/NoticeRow";
import type { HomeNotice } from "./data";

/** The photo notices of the Home, each a full row. */
export function PhotosNotices({ notices }: { notices: readonly HomeNotice[] }) {
  return notices.map((notice) => (
    <div key={notice.id} className="col-span-full min-w-0 md:-order-1">
      <NoticeRow
        tone={notice.tone}
        icon={notice.tone === "fault" ? <CloudAlert /> : <Download />}
        title={notice.title}
        detail={notice.detail}
        href={notice.href}
        {...(notice.tone === "fault" ? { actionLabel: "Controlla" } : {})}
      />
    </div>
  ));
}
