import type { TextField, TextReason } from "@/domain/invites";

/**
 * Shared case table for the texts of an invitation (FEAT-2026-026, AC3, BR5). Drives BOTH the unit test of the
 * TypeScript rules (src/domain/invites/texts.cases.test.ts) and the database one, through `invite_text_save`
 * (tests/integration/invite-texts.rules.test.ts).
 *
 * `expected` is written BY HAND: never computed by the code under test. A value is what must be stored (null =
 * empty = the default); a reason is the rule that must refuse it (database detail `{field}:{reason}`).
 * `transport`: NUL and lone surrogates cannot be stored in Postgres and are refused BEFORE the rules with another
 * error; at database level the case only proves that the write fails and stores nothing.
 */
export type InviteTextCase = {
  name: string;
  field: TextField;
  input: string;
  expected: { value: string | null } | { reason: TextReason; token?: string };
  transport?: true;
};

const cases: InviteTextCase[] = [];

function add(
  name: string,
  field: TextField,
  input: string,
  expected: InviteTextCase["expected"],
  transport?: true,
): void {
  cases.push({ name, field, input, expected, ...(transport ? { transport } : {}) });
}
const ok = (value: string | null) => ({ value });
const no = (reason: TextReason, token?: string) => (token === undefined ? { reason } : { reason, token });
const hexOf = (ch: string) => ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0");

// --- Limits, exactly and +1 (code points, after the trim) -------------------------------------------------
add("phrase 90 accepted", "phrase", "a".repeat(90), ok("a".repeat(90)));
add("phrase 91 too long", "phrase", "a".repeat(91), no("too_long"));
add("subject 100 accepted", "subject", "a".repeat(100), ok("a".repeat(100)));
add("subject 101 too long", "subject", "a".repeat(101), no("too_long"));
add("email 500 accepted", "email", "a".repeat(500), ok("a".repeat(500)));
add("email 501 too long", "email", "a".repeat(501), no("too_long"));
add("chat 500 accepted", "chat", "a".repeat(500), ok("a".repeat(500)));
add("chat 501 too long", "chat", "a".repeat(501), no("too_long"));
add("the limit is judged after the trim", "phrase", ` ${"a".repeat(90)}\n`, ok("a".repeat(90)));
add("91 after the trim is too long", "phrase", ` ${"a".repeat(91)} `, no("too_long"));
add("an emoji counts 1 (90 accepted)", "phrase", "😀".repeat(90), ok("😀".repeat(90)));
add("an emoji counts 1 (91 too long)", "phrase", "😀".repeat(91), no("too_long"));
const family = "👨\u200d👩\u200d👧\u200d👦"; // 7 code points, joined with U+200D
add("a composed emoji counts 7 (90 accepted)", "phrase", `${"a".repeat(83)}${family}`, ok(`${"a".repeat(83)}${family}`));
add("a composed emoji counts 7 (91 too long)", "phrase", `${"a".repeat(84)}${family}`, no("too_long"));
add("placeholders count as written (90 accepted)", "phrase", `{nomi}${"a".repeat(84)}`, ok(`{nomi}${"a".repeat(84)}`));
add("placeholders count as written (91 too long)", "phrase", `{nomi}${"a".repeat(85)}`, no("too_long"));

// --- Line breaks and tab ----------------------------------------------------------------------------------
for (const [name, br] of [
  ["CRLF", "\r\n"],
  ["CR", "\r"],
  ["LF", "\n"],
  ["NEL", "\u0085"],
  ["LS", "\u2028"],
  ["PS", "\u2029"],
] as const) {
  add(`${name} becomes LF in the email`, "email", `a${br}b`, ok("a\nb"));
  add(`${name} becomes LF in the chat`, "chat", `a${br}${br}b`, ok("a\n\nb"));
  add(`${name} in the phrase is multi line`, "phrase", `a${br}b`, no("multi_line"));
  add(`${name} in the subject is multi line`, "subject", `a${br}b`, no("multi_line"));
  add(`${name} at the edges is trimmed`, "subject", `${br}ab${br}`, ok("ab"));
}
add("tab becomes one space", "phrase", "a\tb", ok("a b"));
add("tab at the edges is trimmed", "chat", "\ta\t", ok("a"));

// --- Trim and empty ---------------------------------------------------------------------------------------
for (const ch of [
  "\u0020", "\u00a0", "\u1680", "\u2000", "\u2001", "\u2002", "\u2003", "\u2004", "\u2005", "\u2006", "\u2007",
  "\u2008", "\u2009", "\u200a", "\u200b", "\u202f", "\u205f", "\u2060", "\u3000", "\ufeff",
]) {
  add(`U+${hexOf(ch)} is trimmed at the edges, kept inside`, "phrase", `${ch}a${ch}b${ch}`, ok(`a${ch}b`));
}
for (const ch of ["\u180e", "\u200c", "\u200d", "\u2061", "\u00a1"]) {
  add(`U+${hexOf(ch)} is NOT trimmed`, "phrase", `${ch}ab${ch}`, ok(`${ch}ab${ch}`));
}
add("empty is the default", "phrase", "", ok(null));
add("only spaces is the default", "subject", "    ", ok(null));
add("only invisible characters is the default", "email", "\u00a0\u3000\n\u200b\ufeff\t\r\n", ok(null));
add("only line breaks is the default", "chat", "\u2028\u2029\u0085\r", ok(null));

// --- Control and direction characters ------------------------------------------------------------------
for (const ch of [
  "\u0001", "\u0008", "\u000b", "\u000c", "\u000e", "\u001f", "\u007f", "\u0080", "\u009f", "\u061c", "\u200e",
  "\u200f", "\u202a", "\u202e", "\u2066", "\u2069",
]) {
  add(`U+${hexOf(ch)} is a control character`, "chat", `a${ch}b`, no("control_char"));
}
add("a control character at the edge is not trimmed", "phrase", "\u0001ab", no("control_char"));
add("U+2065 (outside the range) is accepted", "phrase", "a\u2065b", ok("a\u2065b"));
add("U+206A (outside the range) is accepted", "phrase", "a\u206ab", ok("a\u206ab"));
add("NUL", "phrase", "a\u0000b", no("control_char"), true);
add("lone high surrogate", "chat", "a\ud800b", no("control_char"), true);
add("lone low surrogate", "email", "a\udc00b", no("control_char"), true);

// --- Placeholders --------------------------------------------------------------------------------------
for (const field of ["phrase", "subject", "email", "chat"] as const) {
  const all = "{nomi} {vi} {sposi} {data} {ora} {luogo}";
  add(`every placeholder is accepted in ${field}`, field, all, ok(all));
  add(`{nome} is refused in ${field}`, field, "Ciao {nome}", no("unknown_placeholder", "{nome}"));
}
add("{Nomi} refused (case matters)", "chat", "{Nomi}", no("unknown_placeholder", "{Nomi}"));
add("{partner} belongs to the other emails", "email", "{partner}", no("unknown_placeholder", "{partner}"));
add("{link} refused: the app always adds the link", "chat", "apri {link}", no("unknown_placeholder", "{link}"));
add("{} refused", "phrase", "a {} b", no("unknown_placeholder", "{}"));
add("{ nomi } with spaces refused", "phrase", "{ nomi }", no("unknown_placeholder", "{ nomi }"));
add("the first unknown one is named", "phrase", "{nomi} {x} {y}", no("unknown_placeholder", "{x}"));
add("a lone { is text", "phrase", "a { b", ok("a { b"));
add("a lone } is text", "phrase", "a } b", ok("a } b"));
add("{{nomi}} holds a valid placeholder", "phrase", "{{nomi}}", ok("{{nomi}}"));
add("{a{b} holds {b}, unknown", "phrase", "{a{b}", no("unknown_placeholder", "{b}"));
add("{ and } on different lines are text", "chat", "{x\n}", ok("{x\n}"));
add("an unknown placeholder on the next line is found", "email", "ok\n{x}", no("unknown_placeholder", "{x}"));
add("a web address is accepted: only the couple writes here", "chat", "www.example.test", ok("www.example.test"));

// --- Several violations at once: the order of the reasons ------------------------------------------------
add("too long beats control", "phrase", `\u0001${"a".repeat(90)}`, no("too_long"));
add("too long beats multi line", "subject", `a\n${"b".repeat(100)}`, no("too_long"));
add("too long beats placeholder", "chat", `{x}${"a".repeat(500)}`, no("too_long"));
add("control beats multi line", "phrase", "a\nb\u0001", no("control_char"));
add("control beats placeholder", "email", "{x}\u007f", no("control_char"));
add("multi line beats placeholder", "subject", "{x}\na", no("multi_line"));

// --- Very long inputs: the rules stay linear ----------------------------------------------------------------
add("200k spaces then a", "chat", `${" ".repeat(200000)}a`, ok("a"));
add("200k plain characters", "chat", "a".repeat(200000), no("too_long"));

export const INVITE_TEXT_CASES: readonly InviteTextCase[] = cases;
