"use client";

import Link from "next/link";
import { Popover } from "radix-ui";
import { Info } from "lucide-react";
import { formatShortDate } from "@/components/format";
import { AddButton } from "@/components/AddButton";
import { PageHeader } from "@/components/PageHeader";
import { ReferenceBadge } from "@/components/ReferenceBadge";
import { Button } from "@/components/ui/button";
import { COPY } from "./copy";
import type { Filters, AssigneeFilter } from "./filters";
import { AssigneeShortcut, FiltersPanel } from "./FiltersPanel";
import { DATE_DECISION_HREF } from "./links";
import { ScenarioPicker } from "./ScenarioPicker";
import type { PercorsoView } from "./view";

/** The "Cos'è?" help next to the badge (design §3.8): four concepts in plain words. */
function ReferenceHelp({ nearest }: { nearest: boolean }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button type="button" variant="ghost" size="sm" data-testid="reference-help">
          <Info aria-hidden />
          Cos&apos;è?
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="bg-card text-foreground border-border z-50 w-80 max-w-[90vw] rounded-lg border p-4 text-base shadow-lg"
        >
          <dl className="flex flex-col gap-2">
            <div>
              <dt className="font-semibold">Riferimento</dt>
              <dd>La data su cui il Percorso calcola le scadenze.</dd>
            </div>
            <div>
              <dt className="font-semibold">Provvisorio</dt>
              <dd>Finché la data non è scelta.</dd>
            </div>
            <div>
              <dt className="font-semibold">Definitivo</dt>
              <dd>Dopo che la coppia ha scelto la data.</dd>
            </div>
            <div>
              <dt className="font-semibold">Anteprima</dt>
              <dd>
                Guardare come cambierebbero le scadenze con un altro scenario, senza salvare nulla.
              </dd>
            </div>
          </dl>
          {nearest ? (
            <p className="text-muted-foreground mt-2 text-sm">{COPY.nearestExplanation}</p>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Status line of the reference: "Scadenze calcolate sul 3 set 2027" (a period: "dal 1 mag 2028"). */
export function referenceLine(view: PercorsoView): string | null {
  const reference = view.reference;
  if (!reference) return null;
  const { scenario } = reference;
  return scenario.kind === "period"
    ? `Scadenze calcolate dal ${formatShortDate(scenario.dateFrom)} (primo giorno del periodo)`
    : `Scadenze calcolate sul ${scenario.dateText}`;
}

/**
 * Header of the Percorso: the title, then the reference (date, badge, scenario) and whose tasks are
 * shown with the filters. On a phone a card and a row under it; from 1024 px one band.
 */
export function PercorsoHeader({
  view,
  filters,
  onFiltersChange,
  partnerName,
  previewId,
  matchCount,
  onAdd,
}: {
  view: PercorsoView;
  filters: Filters;
  onFiltersChange: (filters: Filters) => void;
  partnerName: string;
  previewId: string | null;
  matchCount: number;
  /** Null while a date is only being tried out: nothing can be added then. */
  onAdd: (() => void) | null;
}) {
  const { reference } = view;
  const line = referenceLine(view);
  // the date is the part in bold
  const dateAt = line
    ? line.indexOf(reference?.scenario.kind === "period" ? "dal " : "sul ") + 4
    : 0;
  return (
    <div className="flex flex-col" data-testid="percorso-header">
      <PageHeader
        title={
          // focus comes back here when a task is gone (PercorsoScreen)
          <span id="percorso-title" tabIndex={-1}>
            {COPY.title}
          </span>
        }
        help="/percorso"
        action={
          onAdd ? <AddButton label="Aggiungi un compito" testId="task-add" onClick={onAdd} /> : null
        }
      />

      <div className="lg:bg-card lg:shadow-card flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:rounded-xl lg:px-5 lg:py-2.5">
        <div
          // beside the controls: it wraps inside itself, they stay on the right
          className="bg-card shadow-card flex min-w-0 flex-col gap-2 rounded-lg p-4 lg:min-w-[22rem] lg:flex-1 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-3 lg:gap-y-1 lg:bg-transparent lg:p-0 lg:shadow-none"
          data-testid="reference-status"
        >
          {reference && line ? (
            <>
              <p className="text-base">
                {line.slice(0, dateAt)}
                <strong className="font-semibold">{line.slice(dateAt)}</strong>
              </p>
              <div className="flex flex-wrap items-center gap-1">
                <ReferenceBadge
                  status={reference.status}
                  setBy={reference.source === "manual" ? reference.setByName : null}
                  locationName={reference.scenario.locationText}
                />
                <ReferenceHelp nearest={reference.source === "automatic" && view.pickerAvailable} />
              </div>
              {view.pickerAvailable ? (
                <ScenarioPicker
                  scenarios={view.pickerScenarios}
                  reference={reference}
                  previewId={view.preview ? previewId : null}
                />
              ) : null}
              {view.decisionTaken ? (
                <p className="text-muted-foreground text-sm lg:w-full">
                  {COPY.decisionTakenExplanation}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <p className="text-muted-foreground text-base">{COPY.noScenario}</p>
              <Button asChild variant="outline" className="self-start lg:self-center">
                <Link href={DATE_DECISION_HREF}>{COPY.addFirstScenario}</Link>
              </Button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 lg:ml-auto lg:justify-end lg:gap-3">
          <AssigneeShortcut
            value={filters.assignee}
            onChange={(assignee: AssigneeFilter) => onFiltersChange({ ...filters, assignee })}
            partnerName={partnerName}
          />
          <div className="lg:order-first">
            <FiltersPanel
              filters={filters}
              onChange={onFiltersChange}
              partnerName={partnerName}
              matchCount={matchCount}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
