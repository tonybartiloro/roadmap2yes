"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/components/use-hydrated";
import { OPTION_CARD } from "@/features/settings/card";
import { saveSettings } from "./actions";
import type { Page } from "./CollectionCards";
import { Field, WRAP } from "./parts";
import { useAct } from "./use-act";

const RANGES = {
  photo: [1, 50],
  video: [1, 500],
  guest: [10, 5000],
  total: [1, 10_000_000],
} as const;

/** A whole number inside its range, or null. */
function megabytes(text: string, [from, to]: readonly [number, number]): number | null {
  const value = Number(text.trim());
  return /^\s*\d+\s*$/.test(text) && value >= from && value <= to ? value : null;
}

export function LimitsCard({ page }: { page: Page }) {
  // A new version (saved here or by the partner) redraws the fields with what is stored.
  return <Limits key={page.version ?? 0} page={page} />;
}

function Limits({ page }: { page: Page }) {
  const hydrated = useHydrated();
  const { pending, act, notice } = useAct();
  const [photo, setPhoto] = useState(String(page.maxPhotoMb));
  const [video, setVideo] = useState(String(page.maxVideoMb));
  const [guest, setGuest] = useState(String(page.maxGuestMb));
  const [total, setTotal] = useState(page.maxTotalMb === null ? "" : String(page.maxTotalMb));
  const [videos, setVideos] = useState(page.allowVideos ? "yes" : "no");
  const [checked, setChecked] = useState(false);

  const values = {
    photo: megabytes(photo, RANGES.photo),
    video: megabytes(video, RANGES.video),
    guest: megabytes(guest, RANGES.guest),
    total: total.trim() === "" ? undefined : megabytes(total, RANGES.total),
  };
  const error = (name: keyof typeof RANGES) =>
    checked && values[name] === null
      ? `Un numero intero da ${RANGES[name][0]} a ${RANGES[name][1].toLocaleString("it-IT")}.`
      : undefined;
  const readOnly = !page.canWrite;
  const common = { inputMode: "numeric" as const, disabled: readOnly };

  return (
    <section aria-labelledby="limiti" className={OPTION_CARD}>
      <div>
        <h2 id="limiti" className="text-section">
          Limiti
        </h2>
        <p className="text-muted-foreground text-sm">In MB, come li mostrano i telefoni.</p>
      </div>
      <form
        method="post"
        noValidate
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setChecked(true);
          if (Object.values(values).includes(null)) return;
          act(
            "la modifica ai limiti",
            () =>
              saveSettings(page.version, {
                max_photo_mb: values.photo!,
                max_video_mb: values.video!,
                max_guest_mb: values.guest!,
                max_total_mb: values.total ?? null,
                allow_videos: videos === "yes",
              }),
            () => toast.success("Limiti salvati."),
          );
        }}
      >
        <div className="grid grid-cols-2 items-start gap-3 max-[359px]:grid-cols-1">
          <Field
            id="max-photo"
            label="Una foto (MB)"
            value={photo}
            onChange={setPhoto}
            error={error("photo")}
            {...common}
          />
          <Field
            id="max-video"
            label="Un video (MB)"
            value={video}
            onChange={setVideo}
            error={error("video")}
            {...common}
          />
          <Field
            id="max-guest"
            label="Ogni ospite (MB)"
            value={guest}
            onChange={setGuest}
            error={error("guest")}
            {...common}
          />
          <Field
            id="max-total"
            label="In tutto (MB)"
            value={total}
            onChange={setTotal}
            error={error("total")}
            placeholder="Senza limite"
            {...common}
          />
        </div>
        <p className="text-muted-foreground text-sm">
          “In tutto” vuoto vuol dire tutto lo spazio collegato. Abbassare un limite non cancella
          niente.
        </p>
        <div className="flex flex-col gap-2">
          <p className="font-semibold">Si possono caricare</p>
          {readOnly ? (
            <p>{page.allowVideos ? "Foto e video" : "Solo foto"}</p>
          ) : (
            <Segmented
              label="Si possono caricare"
              value={videos}
              onChange={setVideos}
              className="w-full"
              options={[
                { value: "yes", label: "Foto e video" },
                { value: "no", label: "Solo foto" },
              ]}
            />
          )}
        </div>
        {readOnly ? null : (
          <Button type="submit" className={`${WRAP} sm:self-start`} disabled={pending || !hydrated}>
            Salva i limiti
          </Button>
        )}
      </form>
      {notice}
    </section>
  );
}
