import { PageHeaderSkeleton } from "@/components/PageHeader";
import { TRAILS } from "@/components/trails";

const BLOCK = "animate-pulse motion-reduce:animate-none";
const CARD = `${BLOCK} bg-card shadow-card rounded-xl`;

/** The shape of the card page while it loads: title, choices and sheet. */
export default function PhotoCardLoading() {
  return (
    <div
      className="flex flex-col gap-4"
      role="status"
      aria-label="Sto preparando il cartoncino"
      data-wide=""
    >
      <PageHeaderSkeleton trail={TRAILS["/invitati/foto/cartoncino"]} className="mb-0 md:mb-0" />
      <div className="grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className={`${BLOCK} bg-muted h-[28rem] rounded-xl lg:col-start-2 lg:row-start-1`} />
        <div className={`${CARD} h-96 lg:col-start-1 lg:row-start-1`} />
      </div>
    </div>
  );
}
