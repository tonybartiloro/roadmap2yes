import { Mail, MessageCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { telHref, whatsappNumber } from "@/domain/suppliers";
import type { SupplierContacts } from "./types";

/** Encoded: `a?bcc=x@example.test` would otherwise add a hidden copy to what is written. */
const mailHref = (email: string) => `mailto:${encodeURIComponent(email).replaceAll("%40", "@")}`;

/** "Chiama", "WhatsApp", "Email": only those whose data is there; they share the row's width. */
export function ContactButtons({ supplier }: { supplier: SupplierContacts }) {
  const { name, phone, email } = supplier;
  const tel = phone ? telHref(phone) : null;
  const chat = phone ? whatsappNumber(phone) : null;
  const links = [
    tel ? { href: tel, label: "Chiama", of: `Chiama ${name}`, Icon: Phone } : null,
    chat
      ? {
          href: `https://wa.me/${chat}`,
          label: "WhatsApp",
          of: `WhatsApp, scrivi a ${name}`,
          Icon: MessageCircle,
          outside: true,
        }
      : null,
    email ? { href: mailHref(email), label: "Email", of: `Email a ${name}`, Icon: Mail } : null,
  ].filter((link) => link !== null);
  if (links.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {links.map(({ href, label, of, Icon, outside }) => (
        <Button
          key={label}
          asChild
          variant="secondary"
          className="text-primary flex-auto px-3 max-xl:gap-1.5 max-xl:px-2 max-xl:text-sm"
        >
          <a
            href={href}
            aria-label={of}
            {...(outside ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            <Icon aria-hidden />
            {label}
          </a>
        </Button>
      ))}
    </div>
  );
}
