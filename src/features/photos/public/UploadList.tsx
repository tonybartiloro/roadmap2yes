"use client";

import { Check, CircleAlert, Clock, Film, Image as ImageIcon, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sizeText } from "@/domain/photos";
import { isActive, type UploadItem } from "./upload-engine";

function statusLine(item: UploadItem, online: boolean) {
  if (!online && isActive(item)) {
    return { icon: WifiOff, text: "Aspetto la connessione", tone: "text-gold-text" };
  }
  switch (item.status) {
    case "queued":
      return { icon: Clock, text: "In attesa", tone: "text-muted-foreground" };
    case "preparing":
      return { icon: Clock, text: "Preparo…", tone: "text-muted-foreground" };
    case "sending":
      return {
        icon: null,
        text: `Sto caricando ${Math.floor((item.sent / item.bytes) * 100)}%`,
        tone: "text-muted-foreground",
      };
    case "waiting":
      return { icon: Clock, text: item.note ?? "Riprovo tra poco", tone: "text-gold-text" };
    case "done":
      return { icon: Check, text: "Caricata", tone: "text-success" };
    case "already":
      return { icon: Check, text: "Già caricata", tone: "text-success" };
    default:
      return { icon: CircleAlert, text: item.note ?? "", tone: "text-destructive" };
  }
}

function Row({
  item,
  online,
  onRemove,
  onRetry,
}: {
  item: UploadItem;
  online: boolean;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const { icon: Icon, text, tone } = statusLine(item, online);
  const bad = item.status === "refused" || item.status === "failed";
  const video = item.kind === "video";
  const Placeholder = video ? Film : ImageIcon;
  const arrived = item.status === "done" || item.status === "already";
  const status = (
    <>
      <p className={`mt-1 flex items-start gap-1.5 text-base ${tone}`}>
        {Icon ? <Icon className="mt-1 size-4 flex-none" aria-hidden="true" /> : null}
        <span>{text}</span>
      </p>
      {item.status === "failed" ? (
        <Button type="button" variant="outline" className="mt-2" onClick={onRetry}>
          Riprova
        </Button>
      ) : null}
    </>
  );
  return (
    <li
      className={`grid grid-cols-[3.5rem_minmax(0,1fr)_2.75rem] items-start gap-x-3 py-3 pr-2 pl-4 ${bad ? "bg-wine-soft" : ""}`}
    >
      <span className="bg-muted text-muted-foreground flex size-14 items-center justify-center overflow-hidden rounded-md">
        {item.thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- a picture in the phone's memory
          <img src={item.thumb} alt="" className="size-full object-cover" />
        ) : (
          <Placeholder className="size-6" aria-hidden="true" />
        )}
      </span>
      <div className={`min-w-0 ${bad ? "self-center" : ""}`}>
        <p className="flex items-baseline justify-between gap-3">
          <b className="truncate">{item.label}</b>
          <span className="text-muted-foreground flex-none text-base tabular-nums">
            {sizeText(item.bytes)}
          </span>
        </p>
        {isActive(item) ? (
          <progress
            className="bg-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary mt-1.5 block h-2 w-full appearance-none overflow-hidden rounded-full border-0"
            max={item.bytes}
            value={item.sent}
            aria-label={`${item.label}, caricamento`}
          />
        ) : null}
        {bad ? null : status}
      </div>
      {arrived ? (
        <span />
      ) : (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Togli ${item.label}`}
          className="hover:bg-muted focus-visible:ring-ring mt-1.5 flex size-11 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      )}
      {/* why it did not go: the whole width, or a small phone reads it in a narrow column */}
      {bad ? <div className="col-span-full mt-1">{status}</div> : null}
    </li>
  );
}

export function UploadList({
  items,
  online,
  onRemove,
  onRetry,
}: {
  items: readonly UploadItem[];
  online: boolean;
  onRemove: (key: number) => void;
  onRetry: (key: number) => void;
}) {
  return (
    <ul className="bg-card shadow-card divide-border divide-y overflow-hidden rounded-xl">
      {items.map((item) => (
        <Row
          key={item.key}
          item={item}
          online={online}
          onRemove={() => onRemove(item.key)}
          onRetry={() => onRetry(item.key)}
        />
      ))}
    </ul>
  );
}
