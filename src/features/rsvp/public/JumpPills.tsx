import type { CSSProperties } from "react";
import styles from "./page-layout.module.css";

export type Jump = { id: string; label: string; wideOnly?: boolean };

/** The links that jump to the sections that are there. Plain anchors: they work without JavaScript. */
export function JumpPills({ items }: { items: readonly Jump[] }) {
  const onPhone = items.filter((item) => !item.wideOnly).length;
  if (onPhone < 2) return null;
  // Rows of three; four make two rows of two, never a lonely one.
  const per = onPhone === 4 ? 2 : Math.min(onPhone, 3);
  return (
    <nav aria-label="In questa pagina" className={styles.column}>
      <ul className={styles.pills} style={{ "--per": per } as CSSProperties}>
        {items.map((item) => (
          <li key={item.id} data-wide-only={item.wideOnly ? "" : undefined}>
            <a
              href={`#${item.id}`}
              className="bg-card shadow-card flex h-11 items-center justify-center rounded-full px-1 text-[15px] font-semibold whitespace-nowrap lg:h-[46px] lg:text-base"
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
