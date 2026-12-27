import {
  Bell,
  BellRing,
  CalendarHeart,
  Camera,
  Info,
  KeyRound,
  Mail,
  Palette,
  MailPlus,
  Send,
  SlidersHorizontal,
  UserCog,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { COPY } from "@/features/email-service/copy";
import { LIST_COPY } from "@/features/email-texts/copy";

export interface OptionItem {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

/** The pages of Opzioni, in their three groups (design D7): the page and the side index read them. */
export const OPTION_GROUPS: ReadonlyArray<{ title: string; links: readonly OptionItem[] }> = [
  {
    title: "Voi",
    links: [
      {
        href: "/altro/profili",
        label: "Profili",
        description: "I dati tuoi e del tuo partner.",
        icon: UserCog,
      },
      {
        href: "/altro/account",
        label: "Il tuo accesso",
        description: "Cambia il tuo codice o l'email con cui entri.",
        icon: KeyRound,
      },
      {
        href: "/altro/invito",
        label: "Invito al partner",
        description: "Stato dell'invito, link e nuovo invio.",
        icon: MailPlus,
      },
    ],
  },
  {
    title: "Matrimonio",
    links: [
      {
        href: "/altro/impostazioni",
        label: "Impostazioni nozze",
        description: "Rito, date, invitati, stile, luogo e budget iniziale.",
        icon: SlidersHorizontal,
      },
      {
        href: "/altro/aspetto",
        label: "Aspetto",
        description: "Il tema dell'app, chiaro o scuro.",
        icon: Palette,
      },
      {
        href: "/altro/foto-ospiti",
        label: "Foto degli ospiti",
        description: "Il QR per gli invitati e dove finiscono le foto.",
        icon: Camera,
      },
      {
        href: "/altro/giorno",
        label: "Il giorno del matrimonio",
        description: "La pagina da usare quel giorno, anche senza rete.",
        icon: CalendarHeart,
      },
    ],
  },
  {
    title: "Email e avvisi",
    links: [
      {
        href: "/altro/avvisi",
        label: "Avvisi sul telefono",
        description: "Sapere subito quando un invitato risponde.",
        icon: BellRing,
      },
      {
        href: "/altro/promemoria",
        label: "Promemoria email",
        description: "Scegli quali email ricevere.",
        icon: Bell,
      },
      {
        href: "/altro/testi-email",
        label: LIST_COPY.menuTitle,
        description: LIST_COPY.menuDescription,
        icon: Mail,
      },
      {
        href: "/altro/servizio-email",
        label: COPY.title,
        description: COPY.menuDescription,
        icon: Send,
      },
    ],
  },
];

export const INFO_ITEM: OptionItem = {
  href: "/altro/info",
  label: "Info",
  description: "Versione e stato del servizio.",
  icon: Info,
};
