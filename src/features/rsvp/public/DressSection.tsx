import type { DressColour } from "@/domain/page/contract";
import { CARD, CARD_TITLE } from "./styles";

/** Longer names than this do not fit four (or, on a phone, two) to a row without breaking badly. */
export const LONG_NAME = 10;

/** "Come vestirsi": words, colours, or both. The name is always written: a colour alone says nothing. */
export function DressSection({ text, colours }: { text: string; colours: readonly DressColour[] }) {
  const columns = colours.some((colour) => colour.name.length > LONG_NAME)
    ? "@[26rem]:grid-cols-2"
    : "@[16.5rem]:grid-cols-2 @[36rem]:grid-cols-4";
  return (
    <section id="vestiti" aria-labelledby="vestiti-titolo" className={`${CARD} @container`}>
      <h2 id="vestiti-titolo" className={CARD_TITLE}>
        Come vestirsi
      </h2>
      {text ? <p className="mt-2 text-pretty wrap-anywhere whitespace-pre-line">{text}</p> : null}
      {colours.length > 0 ? (
        <ul className={`mt-4 grid grid-cols-1 gap-2.5 ${columns}`}>
          {colours.map((colour, index) => (
            <li
              key={index}
              className="bg-pill flex min-h-12 min-w-0 items-center gap-3 rounded-full py-1.5 pr-3 pl-[7px] text-base leading-5 font-semibold"
            >
              <span
                aria-hidden="true"
                className="size-[34px] shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.14),inset_0_6px_8px_rgb(255_255_255/0.25)]"
                style={{ backgroundColor: colour.hex }}
              />
              <span className="min-w-0 wrap-anywhere">{colour.name}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
