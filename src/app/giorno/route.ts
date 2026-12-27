import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadDayData } from "@/features/day/page/data";
import { renderDay, renderDayMessage, type DayFonts } from "@/features/day/page/document";
import { theDay } from "@/domain/day";
import { DAY_COPY_HEADER, DAY_DATE_HEADER, DAY_HOURS_HEADER } from "@/features/day/headers";
import { getNow } from "@/lib/clock";
import type { PlainDate } from "@/lib/dates/plain-date";
import { createClient } from "@/lib/supabase/server";
import { getTheme } from "@/themes/approved";
import { getActiveThemeId } from "@/themes/server";

/**
 * The page of the wedding day (FEAT-2026-039): one complete HTML document, the only thing the service worker keeps.
 * `X-R2Y-Giorno: ok` = read in full, may replace the copy on the phone; `no` = this person may not have one.
 * Without the header (a part not read, an error) a kept copy is shown instead.
 */

const FILES = "src/themes/files";

async function fonts(): Promise<DayFonts> {
  const read = (file: string) =>
    readFile(path.join(process.cwd(), FILES, `${file}.woff2`), "base64").catch(() => "");
  const [heading, headingExt, body, bodyExt] = await Promise.all([
    read("cormorant-garamond-600-latin"),
    read("cormorant-garamond-600-latin-ext"),
    read("figtree-variable-latin"),
    read("figtree-variable-latin-ext"),
  ]);
  return { heading, headingExt, body, bodyExt };
}

function html(body: string, status: number, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      ...headers,
    },
  });
}

function dayHeaders(date: PlainDate): Record<string, string> {
  const { from, until } = theDay(date);
  return { [DAY_DATE_HEADER]: date, [DAY_HOURS_HEADER]: `${from}-${until}` };
}

export async function GET(): Promise<Response> {
  try {
    const now = await getNow();
    const [db, themeId, faces] = await Promise.all([createClient(), getActiveThemeId(), fonts()]);
    const data = await loadDayData(db, now);
    if (!data) {
      return html(
        renderDayMessage(
          "Pagina non disponibile",
          "Il vostro accesso non comprende questa pagina.",
        ),
        403,
        { [DAY_COPY_HEADER]: "no" },
      );
    }
    const page = renderDay({ data, now, theme: getTheme(themeId), fonts: faces });
    return html(page, 200, {
      ...(data.complete ? { [DAY_COPY_HEADER]: "ok" } : {}),
      ...(data.date && data.dateState === "chosen" ? dayHeaders(data.date) : {}),
    });
  } catch (error) {
    console.error(`[giorno] failed: ${error instanceof Error ? error.name : "unknown"}`);
    return html(renderDayMessage("Non riesco a leggere la pagina", "Riprovate fra poco."), 503);
  }
}
