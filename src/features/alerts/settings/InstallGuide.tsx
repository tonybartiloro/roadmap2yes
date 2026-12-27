import type { ReactNode } from "react";

/*
 * The three steps to have the app on the Home screen of an iPhone or iPad, which is where its alerts live. The
 * drawings are ours and only show where to tap: no artwork of Apple.
 */
function Drawing({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 96 96"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="bg-soft text-muted-foreground size-24 shrink-0 rounded-lg max-[359px]:size-20"
    >
      {children}
    </svg>
  );
}

/** Where the finger goes: a filled disc in the colour of the buttons. */
const Spot = ({ x, y, r = 14 }: { x: number; y: number; r?: number }) => (
  <circle cx={x} cy={y} r={r} className="fill-primary" stroke="none" />
);

const share = (
  <Drawing>
    <path d="M18 14h60" opacity=".45" />
    <path d="M18 26h44" opacity=".45" />
    <path d="M18 38h52" opacity=".45" />
    <path d="M8 56h80" />
    <Spot x={48} y={74} />
    <g className="stroke-primary-foreground">
      <path d="M44 72h-3v10h14V72h-3" />
      <path d="M48 77V65m-4 4 4-4 4 4" />
    </g>
  </Drawing>
);

const addToHome = (
  <Drawing>
    <rect x="10" y="14" width="76" height="68" rx="10" />
    <path d="M22 30h36M22 66h30" opacity=".45" />
    <rect x="10" y="39" width="76" height="18" className="fill-primary" stroke="none" />
    <g className="stroke-primary-foreground">
      <path d="M22 48h30" />
      <rect x="62" y="42" width="12" height="12" rx="3" />
      <path d="M68 45v6m-3-3h6" />
    </g>
  </Drawing>
);

const homeScreen = (
  <Drawing>
    <g opacity=".45">
      <rect x="14" y="14" width="18" height="18" rx="5" />
      <rect x="39" y="14" width="18" height="18" rx="5" />
      <rect x="64" y="14" width="18" height="18" rx="5" />
      <rect x="64" y="42" width="18" height="18" rx="5" />
      <rect x="14" y="42" width="18" height="18" rx="5" />
    </g>
    <rect x="37" y="42" width="22" height="22" rx="6" className="fill-primary" stroke="none" />
    <path
      d="M48 59c-4-3-6-5-6-7.5a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 2.500-2 4.500-6 7.500Z"
      className="stroke-primary-foreground"
      strokeWidth="2"
    />
    <path d="M36 80h24" />
  </Drawing>
);

const STEPS = [
  {
    drawing: share,
    title: "Toccate Condividi",
    detail:
      "È il quadrato con la freccia in su, nella barra di Safari. Se non lo vedete, toccate prima i tre puntini.",
  },
  {
    drawing: addToHome,
    title: "Scegliete “Aggiungi alla schermata Home”",
    detail: "Scorrete l'elenco finché la trovate, poi toccate “Aggiungi”.",
  },
  {
    drawing: homeScreen,
    title: "Aprite roadmap2yes dalla sua icona",
    detail:
      "Vi chiederà di nuovo il codice: è normale. Poi tornate in Opzioni, “Avvisi sul telefono”.",
  },
];

export function InstallGuide() {
  return (
    <ol className="flex flex-col gap-4">
      {STEPS.map(({ drawing, title, detail }, index) => (
        <li key={title} className="flex items-center gap-4">
          {drawing}
          <div className="min-w-0">
            <p className="font-semibold">
              {index + 1}. {title}
            </p>
            <p className="text-muted-foreground text-sm">{detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
