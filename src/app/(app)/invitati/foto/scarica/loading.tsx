import { PageHeaderSkeleton } from "@/components/PageHeader";
import { TRAILS } from "@/components/trails";

const BLOCK = "animate-pulse motion-reduce:animate-none";

/** The shape of "Scarica tutto" while it loads. */
export default function PhotoDownloadLoading() {
  return (
    <div
      className="mx-auto flex w-full max-w-[720px] flex-col gap-4"
      role="status"
      aria-label="Sto contando i file"
    >
      <PageHeaderSkeleton trail={TRAILS["/invitati/foto/scarica"]} className="mb-0 md:mb-0" />
      <div className={`${BLOCK} bg-muted h-8 w-48 rounded-md`} />
      <div className={`${BLOCK} bg-card shadow-card h-48 rounded-xl`} />
    </div>
  );
}
