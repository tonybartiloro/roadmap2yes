import { Logo } from "@/components/brand/Logo";
import { coupleNameList, coupleNames } from "./format";

/** The foot of the guest page: the closing line, the privacy note (design §1.1) and the mark. */
export function RsvpFooter({
  couple,
  one = false,
  party = false,
  test = false,
}: {
  couple: [string | null, string | null];
  /** A link of one person: "Tieni". */
  one?: boolean;
  /** A link of party guests only: never "il matrimonio". */
  party?: boolean;
  /** The test page of "Manda una prova": its link lasts three days, it is not one to keep. */
  test?: boolean;
}) {
  return (
    <footer className="text-muted-foreground flex flex-col items-center gap-3.5 px-1 pt-10 text-center text-[15px] leading-[22px] text-balance wrap-anywhere">
      <p className="text-foreground font-heading-italic max-w-[22rem] text-[27px] leading-[34px] text-balance">
        {test
          ? "È una prova: questo link vale solo 72 ore."
          : `${one ? "Tieni" : "Tenete"} questo link: tutto quello che serve sta qui.`}
      </p>
      <p className="max-w-[26rem] lg:max-w-[46rem]">
        Le risposte le vedono solo {coupleNames(couple)}, servono per organizzare{" "}
        {party ? "la festa" : "il matrimonio"}; per farle cancellare scrivi a{" "}
        {coupleNameList(couple).length === 2 ? "loro" : "chi ti ha invitato"}.
      </p>
      <p className="max-w-[26rem] lg:max-w-[46rem]">
        Manca qualcuno o c&apos;è un nome sbagliato? Scrivi a chi ti ha invitato.
      </p>
      {/* the named logo is at the top */}
      <Logo size={22} decorative className="mt-2" />
    </footer>
  );
}
