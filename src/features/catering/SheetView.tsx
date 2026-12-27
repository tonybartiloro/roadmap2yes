import {
  COLUMN_HEADS,
  countsOf,
  dietText,
  notesText,
  PARTY_NOTE,
  waitingText,
  type CateringSheet,
  type SheetBlock,
  type SheetHead,
} from "@/domain/catering";

const WIDTH = "w-10 min-[360px]:w-11 sm:w-[72px] print:w-[72px]";
const NUMBER = `${WIDTH} px-0 text-right align-baseline tabular-nums`;

/** Four numeric columns of one width in every table of the sheet, so they stay one under the other. */
function Columns() {
  return (
    <colgroup>
      <col />
      {COLUMN_HEADS.map((head) => (
        <col key={head} className={WIDTH} />
      ))}
    </colgroup>
  );
}

function Heads({ first }: { first: string }) {
  return (
    <thead>
      <tr className="border-b border-black text-[10px] min-[360px]:text-[11px] sm:text-xs print:text-xs">
        <th scope="col" className="py-1 pr-2 text-left align-bottom font-semibold">
          {first}
        </th>
        {COLUMN_HEADS.map((head) => (
          <th key={head} scope="col" className={`${NUMBER} py-1 font-semibold`}>
            {head}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** One table (or the total) with its diets, its allergies and who is still awaited: never split if it fits a page. */
function Block({ block, strong = false }: { block: SheetBlock; strong?: boolean }) {
  return (
    <tbody
      data-testid="catering-block"
      className={`break-inside-avoid border-b ${strong ? "border-black" : "border-[#999]"}`}
    >
      <tr className={strong ? "text-base font-bold" : "font-semibold"}>
        <th
          scope="row"
          className="pt-2 pr-2 pb-1 text-left align-baseline font-[inherit] [overflow-wrap:anywhere]"
        >
          {block.title}
        </th>
        {countsOf(block).map((n, i) => (
          <td key={i} className={`${NUMBER} pt-2 pb-1`}>
            {n}
          </td>
        ))}
      </tr>
      {block.diets.map((diet) => (
        <tr key={diet.label}>
          <th
            scope="row"
            colSpan={4}
            className="py-0.5 pr-2 pl-3 text-left align-baseline font-normal [overflow-wrap:anywhere]"
          >
            {dietText(diet)}
          </th>
          <td className={`${NUMBER} py-0.5`}>{diet.count}</td>
        </tr>
      ))}
      {[notesText(block), waitingText(block)].map((line) =>
        line ? (
          <tr key={line}>
            <td colSpan={5} className="py-0.5 pl-3 [overflow-wrap:anywhere]">
              {line}
            </td>
          </tr>
        ) : null,
      )}
      <tr aria-hidden>
        <td colSpan={5} className="h-1.5 p-0" />
      </tr>
    </tbody>
  );
}

/** The sheet as it is printed: black on white in every theme, on screen too. */
export function SheetView({ head, sheet }: { head: SheetHead; sheet: CateringSheet }) {
  const groups = [...sheet.tables, ...(sheet.unseated ? [sheet.unseated] : [])];
  return (
    <article
      data-testid="catering-sheet"
      aria-label={head.title}
      className="shadow-card rounded-lg border border-[#ddd] bg-white p-3 text-sm leading-snug text-black sm:p-8 print:rounded-none print:border-0 print:p-0 print:pr-1 print:text-[13px] print:shadow-none"
    >
      <header className="mb-4 border-b-2 border-black pb-3">
        <h2 className="font-heading text-[26px] leading-tight">{head.title}</h2>
        {head.lines.map((line) => (
          <p key={line} className="text-base [overflow-wrap:anywhere]">
            {line}
          </p>
        ))}
        <p className="mt-1">{head.updated}</p>
        {head.missing ? <p className="font-semibold">{head.missing}</p> : null}
      </header>
      <table className="w-full table-fixed border-collapse">
        <Columns />
        <Heads first="A tavola" />
        <Block block={sheet.total} strong />
      </table>
      {groups.length > 0 ? (
        <table className="mt-5 w-full table-fixed border-collapse">
          <Columns />
          <Heads first="Tavolo per tavolo" />
          {groups.map((block) => (
            <Block key={block.key} block={block} />
          ))}
        </table>
      ) : null}
      {sheet.party ? (
        <div className="mt-5 break-inside-avoid-page">
          <p className="font-semibold">{PARTY_NOTE}</p>
          <table className="w-full table-fixed border-collapse">
            <Columns />
            <Heads first="Al party" />
            <Block block={sheet.party} />
          </table>
        </div>
      ) : null}
    </article>
  );
}
