const BLOCK = "animate-pulse motion-reduce:animate-none";

/** The shape of "Scarica tutto" while it loads. */
export default function PhotoDownloadLoading() {
  return (
    <div
      className="mx-auto flex w-full max-w-[720px] flex-col gap-4"
      role="status"
      aria-label="Sto contando i file"
    >
      <div className={`${BLOCK} bg-muted h-12 w-56 rounded-md`} />
      <div className={`${BLOCK} bg-muted h-8 w-48 rounded-md`} />
      <div className={`${BLOCK} bg-card shadow-card h-48 rounded-xl`} />
    </div>
  );
}
