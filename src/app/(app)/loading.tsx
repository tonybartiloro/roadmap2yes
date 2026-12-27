import { Arrive } from "@/components/motion/PageMotion";
import { Skeleton } from "@/components/Skeleton";
import { BrandLink } from "@/components/BrandLink";
import styles from "@/features/home/hero.module.css";

/**
 * Skeleton of the Home (design §6, "Caricamento"): the header already with the theme's roses, the
 * boxes with their final heights. Route-specific `loading.tsx` files are nearer to their pages and
 * win over this one.
 */
export default function AppLoading() {
  return (
    <div
      data-wide=""
      role="status"
      aria-busy="true"
      aria-label="Sto caricando la home"
      className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 md:gap-3.5 lg:grid-cols-12 lg:gap-4"
    >
      <div className="grid min-w-0 lg:col-span-7">
        <div className={styles.hero}>
          <div aria-hidden className={styles.art} />
          <BrandLink variant="pill" className="absolute top-3.5 left-4" />
          <Skeleton className="h-7 w-40" />
          <Skeleton className="mt-2 h-[84px] w-48" />
          <Skeleton className="mt-1.5 h-[30px] w-44" />
          <Skeleton className="mt-2 h-6 w-56 max-w-full" />
          <Skeleton className="mt-2 h-7 w-32 lg:hidden" />
        </div>
      </div>
      <Skeleton className="h-[253px] rounded-lg lg:col-span-5 lg:h-auto lg:rounded-xl" />
      <div className="col-span-full grid auto-cols-fr grid-flow-col gap-2.5 lg:hidden">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-[152px] rounded-lg" />
        ))}
      </div>
      <div className="col-span-full hidden auto-cols-fr grid-flow-col gap-4 lg:grid">
        {[0, 1].map((index) => (
          <Skeleton key={index} className="h-80 rounded-xl" />
        ))}
        <Skeleton className="hidden h-80 rounded-xl min-[1200px]:block" />
      </div>
      <Arrive />
    </div>
  );
}
