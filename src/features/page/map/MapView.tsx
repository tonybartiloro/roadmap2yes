import { MAP_FRAME, type MapDrawing, type MapLayer } from "@/domain/page/contract";
import { toFrame, type MapPoint } from "@/domain/page/map/frame";
import { cn } from "@/lib/utils";
import styles from "./map.module.css";

const COPYRIGHT = "https://www.openstreetmap.org/copyright";

/** From the bottom up: casings first, so that crossing roads join. */
const STACK: [MapLayer, string][] = [
  ["green", styles.green!],
  ["water", styles.water!],
  ["river", styles.river!],
  ["buildings", styles.buildings!],
  ["minor", styles.minorCasing!],
  ["main", styles.mainCasing!],
  ["minor", styles.minor!],
  ["main", styles.main!],
];

/** Where the pin stands, in percent; null when it has been moved out of the drawing. */
function pinAt(drawing: MapDrawing, pin: MapPoint): { left: string; top: string } | null {
  const { x, y } = toFrame(drawing.center, pin);
  if (!(x >= 0 && x <= MAP_FRAME.w && y >= 0 && y <= MAP_FRAME.h)) return null;
  return { left: `${(x / MAP_FRAME.w) * 100}%`, top: `${(y / MAP_FRAME.h) * 100}%` };
}

/**
 * The saved drawing, in the colours of the theme around it. Stateless, for the guests and for the
 * couple. The names are HTML over the drawing, so they stay 12 px at every width.
 */
export function MapView({
  drawing,
  pin,
  placeName,
  className,
}: {
  drawing: MapDrawing;
  /** null = no pin (the caller draws its own). */
  pin: MapPoint | null;
  placeName: string;
  className?: string;
}) {
  const spot = pin ? pinAt(drawing, pin) : null;
  // a tangle of streets gets thinner lines
  const dense = drawing.paths.minor.length + drawing.paths.main.length > 3500;
  // open country: tufts of grass, or the box would look empty
  const sparse =
    drawing.paths.minor.length + drawing.paths.main.length + drawing.paths.buildings.length < 1500;
  return (
    <div
      className={cn(styles.map, className)}
      data-dense={dense || undefined}
      data-sparse={sparse || undefined}
    >
      <div className={styles.picture} role="img" aria-label={`Mappa della zona: ${placeName}`}>
        <svg
          className={styles.drawing}
          viewBox={`0 0 ${MAP_FRAME.w} ${MAP_FRAME.h}`}
          aria-hidden="true"
          focusable="false"
        >
          {STACK.map(([layer, style], i) =>
            drawing.paths[layer] ? (
              <path key={i} className={style} d={drawing.paths[layer]} />
            ) : null,
          )}
        </svg>
        {drawing.labels.map((label) => (
          <span
            key={`${label.kind}-${label.text}`}
            aria-hidden="true"
            className={cn(styles.label, styles[label.kind], !label.phone && styles.wideOnly)}
            style={{
              left: `${label.x}%`,
              top: `${label.y}%`,
              transform: `translate(-50%, -50%) rotate(${label.r}deg)`,
            }}
          >
            {label.text}
          </span>
        ))}
        {spot && (
          <svg
            className={styles.pin}
            style={spot}
            viewBox="-24 -62 48 68"
            aria-hidden="true"
            focusable="false"
          >
            <ellipse className={styles.shadow} cy="1.5" rx="12" ry="4" />
            <path
              className={styles.drop}
              d="M0 0C-5-9-21-22-21-38a21 21 0 0 1 42 0C21-22 5-9 0 0Z"
            />
            <path
              className={styles.heart}
              d="M0-29.5C-9-36-9.5-44-4.5-45-2-45.5-.6-44 0-42.5.6-44 2-45.5 4.5-45 9.5-44 9-36 0-29.5Z"
            />
          </svg>
        )}
      </div>
      <a className={styles.credit} href={COPYRIGHT} rel="noreferrer">
        © OpenStreetMap
      </a>
    </div>
  );
}
