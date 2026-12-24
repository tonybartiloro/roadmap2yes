"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { Button } from "@/components/ui/button";
import type { InviteContent } from "@/domain/invites";
import type { EditableText } from "../data";
import { CARD, CARD_TITLE, SEGMENT, SEGMENTS, SaveError } from "./Blocks";
import { COPY, TEXT_NAMES } from "./copy";
import { FinishedChat, FinishedEmail } from "./FinishedMessage";
import { PhraseField } from "./PhraseField";
import type { InvitesDraft, TextFieldState } from "./use-invites-draft";

type Channel = InvitesDraft["channel"];

/** "Messaggi": the finished chat message or email; the fields come on "Modifica il messaggio". */
export function MessagesCard({
  draft,
  content,
  finished,
  withEmail,
  readOnly,
  fieldOf,
}: {
  draft: InvitesDraft;
  content: InviteContent;
  /** Chat, subject and text with the names of "Per chi" in place. */
  finished: Readonly<Record<"chat" | "subject" | "email", string>>;
  withEmail: boolean;
  readOnly: boolean;
  fieldOf: (field: EditableText) => TextFieldState & { resettable: boolean };
}) {
  const { event, dirty } = draft;
  const { failed, clearFailed } = draft.save;
  const channel: Channel = withEmail ? draft.channel : "chat";
  const unsaved: Record<Channel, boolean> = {
    chat: dirty.has(`${event}.chat`),
    email: dirty.has(`${event}.subject`) || dirty.has(`${event}.email`),
  };
  const [open, setOpen] = useState<Record<Channel, boolean>>({ chat: false, email: false });
  // the field to take the focus: only right after "Modifica il messaggio"
  const [asked, setAsked] = useState<Channel | null>(null);
  // a text not saved is never hidden behind the finished message
  if (unsaved[channel] && !open[channel]) setOpen({ ...open, [channel]: true });
  const mine = failed && /\.(chat|subject|email)$/.test(failed.target) ? failed : null;

  const edit = readOnly ? null : (
    <Button
      type="button"
      variant="outline"
      className="self-start"
      onClick={() => {
        setOpen({ ...open, [channel]: true });
        setAsked(channel);
      }}
    >
      <Pencil aria-hidden /> Modifica il messaggio
    </Button>
  );

  const chat = (
    <>
      <div className="flex min-w-0 flex-col gap-2">
        <FinishedChat content={content} text={finished.chat} />
        <p className="text-muted-foreground text-sm">{COPY.chatArrives}</p>
        {open.chat ? null : edit}
      </div>
      {open.chat && !readOnly ? (
        <PhraseField
          key={event}
          look="page"
          field="chat"
          label={TEXT_NAMES.chat.label}
          multiline
          {...fieldOf("chat")}
          saveLabel="Salva il messaggio"
          autoFocus={asked === "chat"}
        />
      ) : null}
    </>
  );

  const heading = (
    <h2 id="inv-messages" className={CARD_TITLE}>
      Messaggi
    </h2>
  );

  return (
    // `asked` is used once, at the first focus: another event mounts another field, which must not take it
    <section aria-labelledby="inv-messages" className={CARD} onFocus={() => asked && setAsked(null)}>
      {withEmail ? (
        <TabsPrimitive.Root
          value={channel}
          onValueChange={(next) => {
            if (next === "chat" || next === "email") draft.setChannel(next);
          }}
          className="flex min-w-0 flex-col gap-5"
        >
          <div className="flex min-h-11 items-center justify-between gap-3">
            {heading}
            <TabsPrimitive.List aria-label="Come arriva" className={`${SEGMENTS} w-40 shrink-0 min-[22.5rem]:w-44 md:w-[200px]`}>
              {(["chat", "email"] as const).map((name) => (
                <TabsPrimitive.Trigger
                  key={name}
                  value={name}
                  className={SEGMENT}
                  aria-description={unsaved[name] ? "testo non salvato" : undefined}
                >
                  {name === "chat" ? "Chat" : "Email"}
                  {unsaved[name] ? <span aria-hidden className="bg-gold size-2 rounded-full" data-testid="unsaved-dot" /> : null}
                </TabsPrimitive.Trigger>
              ))}
            </TabsPrimitive.List>
          </div>
          <TabsPrimitive.Content value="chat" className="flex min-w-0 flex-col gap-5">
            {chat}
          </TabsPrimitive.Content>
          <TabsPrimitive.Content value="email" className="flex min-w-0 flex-col gap-5">
            <div className="flex min-w-0 flex-col gap-2">
              <FinishedEmail content={content} from={content.coupleText} subject={finished.subject} text={finished.email} />
              {open.email ? null : edit}
            </div>
            {open.email && !readOnly
              ? (["subject", "email"] as const).map((field) => (
                  <PhraseField
                    key={`${event}.${field}`}
                    look="page"
                    field={field}
                    label={TEXT_NAMES[field].label}
                    multiline={field === "email"}
                    {...fieldOf(field)}
                    {...(field === "email" ? { hint: "Il pulsante per aprire l'invito lo aggiunge l'app." } : {})}
                    saveLabel={field === "email" ? "Salva il testo dell'email" : "Salva l'oggetto"}
                    autoFocus={field === "subject" && asked === "email"}
                  />
                ))
              : null}
          </TabsPrimitive.Content>
        </TabsPrimitive.Root>
      ) : (
        <>
          <div className="flex min-h-11 items-center">{heading}</div>
          {chat}
        </>
      )}
      <SaveError failed={mine} onClear={clearFailed} />
    </section>
  );
}
