import { Check, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DIET_OPTIONS, NOTE_MAX, fullName, type Person, type PersonValues } from "./state";

/**
 * One card per person (design §1.1 A.3-4). NATIVE radios and checkboxes (they submit without
 * JavaScript, DES-24); the value is controlled (DES-26). `enhanced` = JavaScript is running: the
 * preferences then show only after "Sì" and the note has a counter; without it they are always
 * visible, labelled "Solo se vieni". Selection is icon + text + border, never colour alone.
 */
export function RsvpPersonCard({
  person,
  value,
  enhanced,
  coupleLabel,
  linkHasParty = false,
  partyLine = null,
  allParty = false,
  past = false,
  describedBy,
  onChange,
}: {
  /** The party's real time and place, when the invitation says them. */
  partyLine?: string | null;
  person: Person;
  value: PersonValues;
  enhanced: boolean;
  coupleLabel: string;
  /** At least one person of the link is party-only: only then the invitation is named on cards. */
  linkHasParty?: boolean;
  /** Everybody on the link is party-only: the page already says it is the party (FEAT-2026-039, rule 5). */
  allParty?: boolean;
  /** The wedding day is behind: nobody is awaited any more. */
  past?: boolean;
  describedBy?: string | undefined;
  onChange: (next: PersonValues) => void;
}) {
  const id = person.id;
  const partyOnly = person.party_only === true;
  const showDiet = !enhanced || value.status === "yes";
  const kind =
    person.category === "child" ? "Bambino" : person.category === "infant" ? "Neonato" : null;

  const choice = (status: "yes" | "no", label: string, Icon: typeof Check) => (
    // The label is centred in the button, chosen or not; the check sits at the left edge, outside
    // the text, and the weight never changes: choosing moves nothing (DES-39). The padding is the
    // same on both sides and wider than the check.
    <label className="border-input has-[:checked]:border-primary has-[:checked]:bg-primary/15 has-[:focus-visible]:ring-ring relative flex min-h-12 cursor-pointer items-center justify-center rounded-full border px-[22px] py-2 text-center text-base leading-5 has-[:checked]:border-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-2">
      <input
        type="radio"
        name={`status:${id}`}
        value={status}
        checked={value.status === status}
        onChange={() =>
          onChange({
            ...value,
            status,
            ...(status === "no" ? { diet: [], note: "" } : {}),
          })
        }
        className="sr-only"
      />
      <Icon
        className={`absolute left-1.5 size-4 ${value.status === status ? "" : "opacity-0"}`}
        aria-hidden="true"
      />
      <span className="font-semibold">{label}</span>
    </label>
  );

  return (
    // The fieldset has no border: a bordered fieldset cuts a gap in its border where a long legend
    // wraps (DES-38). The card is the inner div; the legend is read by screen readers and the
    // visible name is the first line of the card.
    <fieldset
      className="min-w-0 border-0 p-0"
      aria-describedby={describedBy}
      data-testid={`rsvp-person-${id}`}
    >
      <legend className="sr-only">
        {kind ? `${fullName(person)} · ${kind}` : fullName(person)}
      </legend>
      <div className="border-border @container flex flex-col gap-4 border-t pt-4">
        <div className="wrap-anywhere">
          <p className="font-heading text-[26px] leading-[30px]" aria-hidden="true">
            {fullName(person)}
          </p>
          {kind ? (
            <p className="text-muted-foreground text-[15px] leading-[22px]" aria-hidden="true">
              {kind}
            </p>
          ) : null}
          {partyOnly ? (
            <div
              className="text-muted-foreground text-[15px] leading-[22px]"
              data-testid={`rsvp-invite-${id}`}
            >
              {allParty ? (
                <p>Invito al party</p>
              ) : (
                <>
                  <p>Invito: solo al party</p>
                  {past ? null : <p>Ti aspettano al party.</p>}
                </>
              )}
              {/* With the invitation sent and the party time chosen, the real time and place (BR7). For party
                  guests only they are at the top of the page. After the day nothing is left to be told. */}
              {(allParty && partyLine) || (!partyLine && past) ? null : (
                <p>{partyLine ?? "Ora e luogo te li dicono gli sposi."}</p>
              )}
            </div>
          ) : linkHasParty ? (
            <p
              className="text-muted-foreground text-[15px] leading-[22px]"
              data-testid={`rsvp-invite-${id}`}
            >
              Invito: tutto
            </p>
          ) : null}
        </div>
        <input type="hidden" name="p" value={id} />
        <input type="hidden" name={`seen:${id}`} value={person.answered_at ?? ""} />
        {/* side by side where both labels fit on one line, one above the other on the narrowest */}
        <div className="grid grid-cols-1 gap-2.5 @[18.5rem]:grid-cols-2">
          {choice("yes", "Sì, ci sono", Check)}
          {choice("no", "No, non posso", X)}
        </div>
        {showDiet ? (
          <fieldset id={`diet-${id}`} className="flex flex-col gap-1">
            <legend className="mb-1 font-medium">
              Preferenze alimentari (facoltative)
              {enhanced ? null : <span className="text-muted-foreground"> · Solo se vieni</span>}
            </legend>
            {DIET_OPTIONS.map((option) => (
              <label key={option.value} className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  name={`diet:${id}`}
                  value={option.value}
                  checked={value.diet.includes(option.value)}
                  onChange={(event) =>
                    onChange({
                      ...value,
                      diet: event.target.checked
                        ? [...value.diet, option.value]
                        : value.diet.filter((d) => d !== option.value),
                    })
                  }
                  className="accent-primary size-6 shrink-0"
                />
                {option.label}
              </label>
            ))}
            <Label htmlFor={`note-${id}`} className="mt-2 text-base font-medium">
              Allergie o altro (max {NOTE_MAX} caratteri)
            </Label>
            <Input
              id={`note-${id}`}
              name={`note:${id}`}
              value={value.note}
              maxLength={NOTE_MAX}
              // Health data of a third party: no browser form memory or spell-check service (AC11, BR11).
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(event) => onChange({ ...value, note: event.target.value })}
              className="h-12 text-base"
            />
            {enhanced ? (
              <span className="text-muted-foreground text-sm" aria-hidden="true">
                {value.note.length}/{NOTE_MAX}
              </span>
            ) : null}
            <p className="text-muted-foreground text-sm">Lo vedono solo {coupleLabel}.</p>
          </fieldset>
        ) : null}
      </div>
    </fieldset>
  );
}
