"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { InviteEvent } from "@/domain/invites";
import type { EditableText } from "../data";
import { TEXT_NAMES } from "./copy";
import { PhraseField } from "./PhraseField";
import type { TextFieldState } from "./use-invites-draft";

/** "Messaggi": closed until asked; the chat message, and the words of the emails where the app can send them. */
export function MessagesCard({
  event,
  withEmail,
  fieldOf,
}: {
  event: InviteEvent;
  withEmail: boolean;
  fieldOf: (field: EditableText) => TextFieldState;
}) {
  const [open, setOpen] = useState(false);
  const eventWord = event === "wedding" ? "matrimonio" : "party";
  return (
    <section aria-labelledby="inv-messages" className="flex flex-col gap-3">
      <h2 id="inv-messages" className="text-xl font-semibold">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="inv-messages-panel"
          onClick={() => setOpen((current) => !current)}
          className="focus-visible:ring-ring flex min-h-11 w-full items-center justify-between gap-2 rounded-md text-left focus-visible:ring-2 focus-visible:outline-none"
        >
          Messaggi
          <ChevronDown aria-hidden className={`size-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      <div id="inv-messages-panel" hidden={!open} className={withEmail ? "flex flex-col gap-6" : "flex flex-col gap-3"}>
        <p className="text-muted-foreground">
          {withEmail
            ? `Le parole per il ${eventWord}: in chat arrivano insieme al link, per email sopra il pulsante.`
            : `Il messaggio in chat per il ${eventWord}: arriva insieme al link.`}
        </p>
        <PhraseField field="chat" label="Messaggio in chat" multiline {...fieldOf("chat")} saveLabel="Salva il messaggio" />
        {withEmail
          ? (["subject", "email"] as const).map((field) => (
              <PhraseField
                key={field}
                field={field}
                label={TEXT_NAMES[field].label}
                multiline={field === "email"}
                {...fieldOf(field)}
                {...(field === "email" ? { hint: "Il pulsante per aprire l'invito lo aggiunge l'app." } : {})}
                saveLabel={field === "email" ? "Salva il testo dell'email" : "Salva l'oggetto"}
              />
            ))
          : null}
      </div>
    </section>
  );
}
