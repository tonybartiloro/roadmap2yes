import { Button } from "@/components/ui/button";
import type { GuestSheetRsvp } from "./GuestSheet";

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The invitation of one person, in the column and in their sheet: who answers and how it went, then
 * what can be done ("Manda l'invito", "Manda per email", the link, "Inviti mandati").
 */
export function GuestInvite({
  rsvp: { invite, email },
  titled = false,
}: {
  rsvp: GuestSheetRsvp;
  /** Under the heading "Il suo invito": the text does not say "Invito:" again. */
  titled?: boolean;
}) {
  if (!invite && !email) return null;
  const choices = invite?.choices ?? [];
  // the email to this person only, when there is one to send; else the one of the invitation
  const own = email?.onOpen ?? choices.find((c) => c.key === "email")?.onSelect;
  const buttons = choices.filter((c) => c.key !== "email");
  const at = buttons[0]?.key === "send" ? 1 : 0;
  const all = [
    ...buttons.slice(0, at),
    ...(own ? [{ key: "email", text: "Manda per email", label: undefined, onSelect: own }] : []),
    ...buttons.slice(at),
  ];
  return (
    <div className="flex flex-col gap-2">
      {invite ? (
        <p className={titled ? "text-muted-foreground text-base" : "text-base"}>
          {titled ? capitalized(invite.text.replace(/^Invito: /, "")) : invite.text}
        </p>
      ) : null}
      {email ? <p className="text-base [overflow-wrap:anywhere]">{email.text}</p> : null}
      {all.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {all.map((choice, i) => (
            <Button
              key={choice.key}
              type="button"
              variant={i === 0 ? "default" : "outline"}
              className="min-h-11"
              aria-label={choice.label}
              onClick={choice.onSelect}
            >
              {choice.text}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
