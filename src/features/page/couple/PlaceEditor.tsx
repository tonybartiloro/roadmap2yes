"use client";

/**
 * "Dov'è il luogo": the address the guests read, the point (searched on OpenStreetMap, or pasted) and
 * the pin on its drawing. The address goes out only when "Cerca" is pressed, never while typing.
 */
import { useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PAGE_LIMITS, type MapDrawing } from "@/domain/page/contract";
import { inItaly, parsePoint } from "@/domain/page/map/coordinates";
import type { MapPoint } from "@/domain/page/map/frame";
import { Field, Textarea } from "@/features/decisions/form-bits";
import type { FoundPlace } from "@/features/page/map/services";
import { SheetForm } from "@/features/suppliers/SheetFrame";
import { drawMapAction, savePlaceAction, searchPlaceAction } from "./actions";
import { useDraft } from "./drafts";
import { EditorFooter, PARTY_HINT, useSave, type EditorProps } from "./editor";
import { PinMap } from "./PinMap";
import { schemas } from "./schemas";
import type { PageData } from "./types";
import { locationName } from "./view";

export const MAP_FAILED =
  "Non riesco a disegnare la mappa. Gli ospiti vedono indirizzo e pulsanti.";
export const OUTSIDE_ITALY =
  "Il punto è fuori dall'Italia: controllate di non aver scambiato i due numeri.";
export const SHORT_LINK =
  "È un link corto: non contiene il punto. Apritelo e copiate l'indirizzo lungo dal browser, o le coordinate.";
const UNREADABLE =
  "Non trovo il punto. Incollate il link lungo di Google Maps o due numeri come 43.8069, 11.2932.";
export const ADDRESS_CHANGED =
  "L'indirizzo è cambiato: cercate di nuovo il punto, o incollatelo, anche per una piccola correzione.";
const NEW_POINT = "Incollate qui sotto il link o le coordinate del nuovo punto.";
const sameText = (a: string, b: string) =>
  a.trim().replace(/\s+/g, " ") === b.trim().replace(/\s+/g, " ");
const SEARCH_ANSWERS = {
  none: "Nessun risultato. Scrivete via, numero e comune, o usate il link di Google Maps.",
  limit: "La ricerca ha raggiunto il limite per ora. Usate il link di Google Maps o le coordinate.",
  down: "La ricerca non risponde. Usate il link di Google Maps o le coordinate.",
  off: "La ricerca è spenta. Usate il link di Google Maps o le coordinate.",
} as const;

/** How to get the point out of Google Maps, for who has never done it. */
function HowTo() {
  return (
    <ul className="text-muted-foreground flex list-disc flex-col gap-1 pl-5 text-sm">
      <li>Sul telefono: in Google Maps tenete il dito sul posto, poi copiate i due numeri.</li>
      <li>
        Sul computer: clic destro sul posto e clic sui due numeri, oppure copiate l&apos;indirizzo
        lungo dal browser.
      </li>
    </ul>
  );
}

/** Enter in one of the two small fields does its own thing, not the save of the form. */
const onEnter = (run: () => void) => (event: KeyboardEvent) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  run();
};

export function PlaceEditor({ data, ...editor }: EditorProps & { data: PageData }) {
  const { canWrite, searchOn, tilesOn, location } = data;
  const part = data.parts.place;
  const [version, setVersion] = useDraft("place", "version", part.version);
  // as the page reads it now, together with the name of the location shown with it
  const confirmed = part.confirmed;
  const router = useRouter();
  const [address, setAddress] = useDraft("place", "address", part.body ?? "", version);
  const [note, setNote] = useDraft("place", "note", part.note ?? "", version);
  const [point, setPoint] = useDraft<MapPoint | null>(
    "place",
    "point",
    part.lat === null || part.lon === null ? null : { lat: part.lat, lon: part.lon },
    version,
  );
  const [drawing, setDrawing] = useDraft<MapDrawing | null>("place", "drawing", part.map, version);
  /** The address the point was confirmed for; empty = the point came before any address. */
  const [pointFor, setPointFor] = useDraft(
    "place",
    "pointFor",
    part.lat === null ? "" : (part.body ?? ""),
    version,
  );
  /** The point whose drawing is awaited: a slower, older answer is dropped. */
  const asked = useRef<MapPoint | null>(null);
  const [drawState, setDrawState] = useState<"idle" | "drawing" | "failed">(
    point && !drawing ? "failed" : "idle",
  );
  const [searching, setSearching] = useState(false);
  /** What the last search found, with the text it looked for. */
  const [found, setFound] = useState<{ text: string; places: FoundPlace[] } | null>(null);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [pasteMessage, setPasteMessage] = useState<string | null>(null);
  const { pending, formError, setFormError, save, dialog } = useSave(editor, "place", part.visible);
  const name = locationName(location);

  /** The address is no longer the one of the point: its map leaves the form. */
  const stale = point !== null && pointFor.trim() !== "" && !sameText(address, pointFor);

  // Results belong to the text searched: under another address they are not offered.
  const results = found && sameText(found.text, address) ? found.places : [];

  async function draw(at: MapPoint) {
    asked.current = at;
    setDrawState("drawing");
    const made = await drawMapAction(at).catch(() => null);
    if (asked.current !== at) return;
    setDrawing(made);
    setDrawState(made ? "idle" : "failed");
  }

  function choose(at: MapPoint) {
    setPoint(at);
    setPointFor(address);
    setPasteMessage(null);
    setDrawing(null);
    setFound(null);
    void draw(at);
  }

  async function search() {
    if (!address.trim()) return setSearchMessage("Scrivete prima l'indirizzo.");
    if (searching) return;
    setSearching(true);
    setSearchMessage(null);
    setFound(null);
    const text = address;
    const answer = await searchPlaceAction({ text }).catch(() => ({ status: "down" as const }));
    setSearching(false);
    if (answer.status !== "ok") return setSearchMessage(SEARCH_ANSWERS[answer.status]);
    if (answer.places.length === 0) return setSearchMessage(SEARCH_ANSWERS.none);
    setFound({ text, places: answer.places });
  }

  function paste() {
    const read = parsePoint(pasted);
    if (read.status !== "ok") {
      return setPasteMessage(read.status === "short_link" ? SHORT_LINK : UNREADABLE);
    }
    setPasteMessage(null);
    setPasted("");
    choose(read.point);
  }

  function removePoint() {
    asked.current = null;
    setPoint(null);
    setDrawing(null);
    setDrawState("idle");
  }

  function submit() {
    if (!stale) return send(point);
    // the main button asks for the new point
    if (pasted.trim()) return paste();
    if (searchOn) return void search();
    setPasteMessage(NEW_POINT);
  }

  function send(at: MapPoint | null) {
    const shown = location?.id ?? null;
    const parsed = schemas.place.safeParse({ version, address, note, point: at, location: shown });
    if (!parsed.success) return setFormError(parsed.error.issues[0]!.message);
    const values = parsed.data;
    if (values.point && !values.address) {
      return setFormError("Scrivete anche l'indirizzo: è quello che leggono gli ospiti.");
    }
    void save(
      "il luogo",
      { address: values.address, note: values.note, point: values.point },
      version,
      async (version) => {
        const result = await savePlaceAction({ ...values, version });
        // the page is read again: the new name and the question show before the next save
        if (!result.ok && result.code === "location_changed") router.refresh();
        return result;
      },
      (next, result) => {
        const { map } = result as { map: MapDrawing | null };
        setVersion(next);
        setPoint(values.point);
        setPointFor(values.address ?? "");
        setDrawing(map);
        setDrawState(values.point && !map ? "failed" : "idle");
        if (values.point && !map) toast.warning(MAP_FAILED);
      },
      values.address !== null,
    );
  }

  const label = stale
    ? searchOn && !pasted.trim()
      ? "Cerca il nuovo punto"
      : "Usa il nuovo punto"
    : !confirmed
      ? "Sì, è ancora questo"
      : drawing
        ? "Sì, è qui"
        : "Salva";

  return (
    <>
      <SheetForm
        onSubmit={submit}
        footer={
          <EditorFooter
            canWrite={canWrite}
            label={label}
            pending={pending || (!stale && drawState === "drawing")}
            error={formError}
            onCancel={editor.onCancel}
          />
        }
      >
        {!confirmed ? (
          <p className="bg-gold-soft rounded-lg p-4 text-base" data-testid="place-changed">
            <strong className="block">È ancora questo il luogo?</strong>
            In Scelte il luogo è cambiato{name ? `: ora è ${name}` : ""}. Finché non confermate, gli
            ospiti non vedono indirizzo e mappa.
          </p>
        ) : null}
        <p className="text-base">
          <strong className="block [overflow-wrap:anywhere]">
            {name ?? "Luogo da confermare"}
          </strong>
          <span className="text-muted-foreground text-sm">Il nome viene da Scelte.</span>
        </p>

        <div className="flex flex-col gap-1.5">
          <Field
            label="Indirizzo"
            hint={
              canWrite && searchOn
                ? "Lo leggono gli ospiti. Premendo Cerca va a OpenStreetMap."
                : "Lo leggono gli ospiti."
            }
          >
            {(control) => (
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <Input
                  {...control}
                  autoComplete="off"
                  readOnly={!canWrite}
                  maxLength={PAGE_LIMITS.address}
                  placeholder="Via, numero, comune"
                  className={canWrite && searchOn ? undefined : "col-span-2"}
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  onKeyDown={searchOn && canWrite ? onEnter(() => void search()) : undefined}
                />
                {canWrite && searchOn ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-28"
                    disabled={searching}
                    onClick={() => void search()}
                  >
                    <Search aria-hidden />
                    {searching ? "Cerco…" : "Cerca"}
                  </Button>
                ) : null}
              </div>
            )}
          </Field>
          <div role="status">
            {searchMessage ? <p className="text-base">{searchMessage}</p> : null}
          </div>
          {results.length > 0 ? (
            <div className="flex flex-col gap-1.5" data-testid="search-results">
              <p className="text-base font-semibold">Quale è?</p>
              <ul className="flex flex-col gap-1.5">
                {results.map((place, index) => (
                  <li key={index}>
                    <button
                      type="button"
                      className="border-input bg-card hover:bg-muted focus-visible:ring-ring min-h-11 w-full rounded-md border px-3 py-2 text-left text-base [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:outline-none"
                      onClick={() => {
                        setSearchMessage(null);
                        choose({ lat: place.lat, lon: place.lon });
                      }}
                    >
                      {place.label}
                    </button>
                  </li>
                ))}
              </ul>
              <a
                href="https://www.openstreetmap.org/copyright"
                rel="noreferrer"
                target="_blank"
                className="text-muted-foreground inline-flex min-h-11 items-center self-end text-sm underline"
              >
                © OpenStreetMap
              </a>
            </div>
          ) : null}
        </div>

        {canWrite ? (
          <div className="flex flex-col gap-1.5">
            <Field
              label={
                searchOn ? "Oppure un link di Google Maps o le coordinate" : "Il punto sulla mappa"
              }
              hint={
                searchOn
                  ? undefined
                  : "Incollate il link di Google Maps o le coordinate (43.8069, 11.2932)."
              }
            >
              {(control) => (
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <Input
                    {...control}
                    autoComplete="off"
                    inputMode="url"
                    placeholder="43.8069, 11.2932"
                    value={pasted}
                    onChange={(event) => setPasted(event.target.value)}
                    onKeyDown={onEnter(paste)}
                  />
                  <Button type="button" variant="outline" className="w-28" onClick={paste}>
                    Usa
                  </Button>
                </div>
              )}
            </Field>
            <div role="status">
              {pasteMessage ? <p className="text-base">{pasteMessage}</p> : null}
            </div>
            {searchOn ? (
              <details>
                <summary className="text-primary flex min-h-11 cursor-pointer items-center text-base">
                  Come si copiano
                </summary>
                <HowTo />
              </details>
            ) : (
              <HowTo />
            )}
          </div>
        ) : null}

        {stale && canWrite ? (
          <div
            className="bg-gold-soft flex flex-col items-start gap-2 rounded-lg p-4"
            data-testid="address-changed"
          >
            <p role="status" className="text-base">
              {ADDRESS_CHANGED}
            </p>
            <Button type="button" variant="outline" disabled={pending} onClick={() => send(null)}>
              Salva senza mappa
            </Button>
          </div>
        ) : point ? (
          <div className="flex flex-col gap-2">
            {!inItaly(point) ? (
              <p role="alert" className="bg-gold-soft rounded-lg p-4 text-base">
                {OUTSIDE_ITALY}
              </p>
            ) : null}
            {drawState === "drawing" ? (
              <>
                <Skeleton className="aspect-[720/441] w-full shrink-0 rounded-[18px]" />
                <p role="status" className="text-muted-foreground text-sm">
                  Disegno la mappa…
                </p>
              </>
            ) : drawing ? (
              <>
                <div className="shrink-0">
                  <PinMap
                    drawing={drawing}
                    pin={point}
                    placeName={location?.name ?? "il luogo"}
                    onMove={canWrite ? setPoint : undefined}
                  />
                </div>
                {canWrite ? (
                  <p className="text-muted-foreground text-sm">
                    Il segno è nel punto giusto? Se no, trascinatelo sull&apos;ingresso.
                  </p>
                ) : null}
              </>
            ) : (
              <div className="bg-muted flex flex-col items-start gap-2 rounded-lg p-4">
                <p className="text-base">{MAP_FAILED}</p>
                {canWrite && tilesOn ? (
                  <Button type="button" variant="outline" onClick={() => void draw(point)}>
                    Riprova
                  </Button>
                ) : null}
              </div>
            )}
            {canWrite ? (
              <Button
                type="button"
                variant="ghost"
                className="self-start px-0 hover:bg-transparent hover:underline"
                onClick={removePoint}
              >
                Togli il punto e la mappa
              </Button>
            ) : null}
          </div>
        ) : null}

        <Field
          label="Nota per gli ospiti (facoltativa)"
          hint={`Per esempio il parcheggio. ${PARTY_HINT}`}
        >
          {(control) => (
            <Textarea
              {...control}
              rows={3}
              className="shrink-0"
              readOnly={!canWrite}
              maxLength={PAGE_LIMITS.note}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
      </SheetForm>
      {dialog}
    </>
  );
}
