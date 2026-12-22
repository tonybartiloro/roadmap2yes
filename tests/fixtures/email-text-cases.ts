import type { EmailField, EmailKind, TextReason } from "@/domain/email-texts";

/**
 * Shared case table for the text rules (FEAT-2026-020, B10, QA-6). Drives BOTH the unit test of the TypeScript
 * functions and the database test (trigger `email_texts_0_check`, through PostgREST as a partner).
 *
 * `expected` is written BY HAND: never computed by the code under test. A value is what must be stored
 * (null = empty = the default); a reason is the rule that must refuse it (database detail `{field}:{reason}`).
 * `transport`: NUL and lone surrogates cannot be stored in Postgres, PostgREST/Postgres refuse them BEFORE the
 * trigger with another error (not P0001 invalid_text). TypeScript judges them `control_char`; at database level
 * the case only proves that the write fails and stores nothing.
 */
export type CaseExpected = { value: string | null } | { reason: TextReason; token?: string };

export type EmailTextCase = {
  name: string;
  kind: EmailKind;
  field: EmailField;
  input: string;
  expected: CaseExpected;
  transport?: true;
};

const cases: EmailTextCase[] = [];

function add(
  name: string,
  kind: EmailKind,
  field: EmailField,
  input: string,
  expected: CaseExpected,
  transport?: true,
): void {
  cases.push({ name, kind, field, input, expected, ...(transport ? { transport } : {}) });
}
const ok = (value: string | null): CaseExpected => ({ value });
const no = (reason: TextReason, token?: string): CaseExpected =>
  token === undefined ? { reason } : { reason, token };

// --- Limits, exactly and +1 (code points, after the trim) -------------------------------------------------
add("subject 100 accepted", "invite", "subject", "a".repeat(100), ok("a".repeat(100)));
add("subject 101 too long", "invite", "subject", "a".repeat(101), no("too_long"));
add("greeting 80 accepted", "invite", "greeting", "a".repeat(80), ok("a".repeat(80)));
add("greeting 81 too long", "invite", "greeting", "a".repeat(81), no("too_long"));
add("body 1000 accepted", "invite", "body", "a".repeat(1000), ok("a".repeat(1000)));
add("body 1001 too long", "invite", "body", "a".repeat(1001), no("too_long"));
add("digest body 1001 too long", "digest", "body", "a".repeat(1001), no("too_long"));
add("recovery greeting 81 too long", "recovery", "greeting", "a".repeat(81), no("too_long"));
add("the limit is judged after the trim", "invite", "subject", ` ${"a".repeat(100)} `, ok("a".repeat(100)));
add("101 after the trim is too long", "invite", "subject", ` ${"a".repeat(101)} `, no("too_long"));
add("simple emoji counts 1 (100 accepted)", "invite", "subject", "😀".repeat(100), ok("😀".repeat(100)));
add("simple emoji counts 1 (101 too long)", "invite", "subject", "😀".repeat(101), no("too_long"));
const family = "👨\u200d👩\u200d👧\u200d👦"; // 7 code points, joined with U+200D
add("composed emoji is accepted", "invite", "greeting", `Ciao ${family}`, ok(`Ciao ${family}`));
add("composed emoji counts 7 (100 accepted)", "invite", "subject", `${"a".repeat(93)}${family}`, ok(`${"a".repeat(93)}${family}`));
add("composed emoji counts 7 (101 too long)", "invite", "subject", `${"a".repeat(94)}${family}`, no("too_long"));
add("accented letters count 1", "invite", "greeting", "è".repeat(80), ok("è".repeat(80)));

// --- Line breaks and tab ----------------------------------------------------------------------------------
add("CRLF becomes LF", "invite", "body", "a\r\nb", ok("a\nb"));
add("CR becomes LF", "invite", "body", "a\rb", ok("a\nb"));
add("NEL (U+0085) becomes LF", "invite", "body", "a\u0085b", ok("a\nb"));
add("LS (U+2028) becomes LF", "invite", "body", "a\u2028b", ok("a\nb"));
add("PS (U+2029) becomes LF", "invite", "body", "a\u2029b", ok("a\nb"));
add("blank line is kept", "invite", "body", "a\r\n\r\nb", ok("a\n\nb"));
add("LF in the body is accepted", "invite", "body", "a\nb\nc", ok("a\nb\nc"));
add("CRLF in subject is multi line", "invite", "subject", "a\r\nb", no("multi_line"));
add("LF in subject is multi line", "invite", "subject", "a\nb", no("multi_line"));
add("NEL in subject is multi line", "invite", "subject", "a\u0085b", no("multi_line"));
add("LS in greeting is multi line", "invite", "greeting", "a\u2028b", no("multi_line"));
add("LF in greeting is multi line", "invite", "greeting", "a\nb", no("multi_line"));
add("tab becomes one space", "invite", "body", "a\tb", ok("a b"));
add("two tabs become two spaces", "invite", "body", "a\t\tb", ok("a  b"));
add("tab at the edges is trimmed", "invite", "subject", "\ta\t", ok("a"));
add("tab is not a control character", "invite", "greeting", "Ciao\t{nome}", ok("Ciao {nome}"));
add("trailing line breaks are trimmed", "invite", "body", "a\r\n\r\n", ok("a"));
add("edge LS in subject is trimmed (no multi line)", "invite", "subject", "\u2028ab\u2029", ok("ab"));

// --- Trim: every character of the list at both edges, and the ones just outside it ------------------------
const trimmed = [
  "\u0020", "\u000a", "\u00a0", "\u1680", "\u2000", "\u2001", "\u2002", "\u2003", "\u2004", "\u2005",
  "\u2006", "\u2007", "\u2008", "\u2009", "\u200a", "\u200b", "\u202f", "\u205f", "\u2060", "\u3000", "\ufeff",
];
for (const ch of trimmed) {
  const hex = ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0");
  add(`U+${hex} is trimmed at both edges (body)`, "invite", "body", `${ch}ab${ch}`, ok("ab"));
  if (ch !== "\u000a") {
    add(`U+${hex} is trimmed at both edges (subject)`, "invite", "subject", `${ch}${ch}ab${ch}`, ok("ab"));
  }
}
const kept = ["\u180e", "\u200c", "\u200d", "\u2061", "\u00a1", "\u1fff", "\u2fff"];
for (const ch of kept) {
  const hex = ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0");
  add(`U+${hex} is NOT trimmed`, "invite", "greeting", `${ch}ab${ch}`, ok(`${ch}ab${ch}`));
}
add("spaces inside are kept", "invite", "subject", "  a  b  ", ok("a  b"));
add("trim never reaches through a kept character", "invite", "subject", " \u180e a \u180e ", ok("\u180e a \u180e"));
add("U+200B inside is kept", "invite", "subject", "a\u200bb", ok("a\u200bb"));
add("U+2060 inside is kept", "invite", "subject", "a\u2060b", ok("a\u2060b"));
add("U+FEFF inside is kept", "invite", "subject", "a\ufeffb", ok("a\ufeffb"));
add("NBSP inside is kept", "invite", "subject", "a\u00a0b", ok("a\u00a0b"));
add("NNBSP inside is kept", "invite", "subject", "a\u202fb", ok("a\u202fb"));

// --- Empty = null (the default) -------------------------------------------------------------------------
add("empty string is null", "invite", "subject", "", ok(null));
add("only spaces is null", "invite", "greeting", "     ", ok(null));
add("only list characters is null", "invite", "body", "\u00a0\u3000\n\u200b\ufeff\t\r\n", ok(null));
add("only line breaks is null", "digest", "body", "\u2028\u2029\u0085\r", ok(null));
add("empty recovery body is null", "recovery", "body", " ", ok(null));
add("blank reminder subject is null", "reminder", "subject", "   ", ok(null));
add("empty reminder subject is null", "reminder", "subject", "", ok(null));

// --- Reminder subject: not editable --------------------------------------------------------------------
add("reminder subject is not editable", "reminder", "subject", "Scade qualcosa", no("not_editable"));
add("reminder subject not editable beats too long and control", "reminder", "subject", `${"a".repeat(200)}\u0001`, no("not_editable"));
add("reminder greeting is editable", "reminder", "greeting", "Ciao {nome}!", ok("Ciao {nome}!"));
add("reminder body is editable", "reminder", "body", "Guarda cosa scade.", ok("Guarda cosa scade."));

// --- Control and direction characters ------------------------------------------------------------------
const controls = [
  "\u0001", "\u0007", "\u0008", "\u000b", "\u000c", "\u000e", "\u001b", "\u001f", "\u007f", "\u0080",
  "\u008d", "\u0090", "\u009f", "\u061c", "\u200e", "\u200f", "\u202a", "\u202b", "\u202c", "\u202d", "\u202e",
  "\u2066", "\u2067", "\u2068", "\u2069",
];
for (const ch of controls) {
  const hex = ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0");
  add(`U+${hex} is a control character`, "invite", "body", `a${ch}b`, no("control_char"));
}
add("control character at the edge is not trimmed", "invite", "subject", "\u0001ab", no("control_char"));
add("direction mark at the edge is not trimmed", "invite", "subject", "\u200eab\u200f", no("control_char"));
add("control in the greeting", "digest", "greeting", "Ciao\u0007", no("control_char"));
add("U+200D (joiner) inside is accepted", "invite", "subject", "a\u200db", ok("a\u200db"));
add("U+2065 (outside the range) is accepted", "invite", "subject", "a\u2065b", ok("a\u2065b"));
add("U+206A (outside the range) is accepted", "invite", "subject", "a\u206ab", ok("a\u206ab"));
add("U+2029 inside the body is a line break, not a control", "invite", "body", "a\u2029b", ok("a\nb"));
add("U+00A0 is not a control", "invite", "subject", "a\u00a0b", ok("a\u00a0b"));
add("U+00A1 is not a control", "invite", "subject", "a\u00a1b", ok("a\u00a1b"));

// --- Transport: NUL and lone surrogates (database: refused before the trigger) ------------------------------
add("NUL inside", "invite", "subject", "a\u0000b", no("control_char"), true);
add("NUL alone", "invite", "body", "\u0000", no("control_char"), true);
add("lone high surrogate", "invite", "subject", "a\ud800b", no("control_char"), true);
add("lone low surrogate", "invite", "body", "a\udc00b", no("control_char"), true);
add("high surrogate at the end", "invite", "greeting", "ciao\ud83d", no("control_char"), true);

// --- Web addresses -------------------------------------------------------------------------------------
add("http:// refused", "invite", "body", "vai su http://esempio.test", no("web_address"));
add("HTTPS:// refused (upper case)", "invite", "body", "HTTPS://esempio.test", no("web_address"));
add("mixed case scheme refused", "invite", "subject", "hTtP://x", no("web_address"));
add("www. refused", "invite", "body", "www.esempio.test", no("web_address"));
add("WWW. refused (upper case)", "invite", "greeting", "WWW.esempio.test", no("web_address"));
add("Www. refused (mixed case)", "invite", "greeting", "Www.esempio.test", no("web_address"));
add("www. inside a word refused", "invite", "body", "awww.it", no("web_address"));
add("bare domain accepted (B5)", "invite", "body", "scrivi a esempio.test", ok("scrivi a esempio.test"));
add("esempio.test accepted (B5)", "invite", "subject", "esempio.test", ok("esempio.test"));
add("www without a dot accepted", "invite", "subject", "www", ok("www"));
add("www, accepted", "invite", "subject", "www, www", ok("www, www"));
add("wwwx.it accepted", "invite", "subject", "wwwx.it", ok("wwwx.it"));
add("one slash accepted", "invite", "subject", "ftp:/x", ok("ftp:/x"));
add("mailto: accepted", "invite", "subject", "mailto:a", ok("mailto:a"));
add("web address in recovery", "recovery", "body", "apri https://x", no("web_address"));

// --- Placeholders --------------------------------------------------------------------------------------
add("invite {nome} {partner} accepted", "invite", "subject", "{partner} per {nome}", ok("{partner} per {nome}"));
add("digest {partner} accepted", "digest", "body", "{partner} e {nome}", ok("{partner} e {nome}"));
add("reminder {nome} accepted", "reminder", "greeting", "{nome}", ok("{nome}"));
add("recovery {nome} accepted", "recovery", "greeting", "Ciao {nome},", ok("Ciao {nome},"));
add("{partner} in reminder refused", "reminder", "body", "con {partner}", no("unknown_placeholder", "{partner}"));
add("{partner} in recovery subject refused", "recovery", "subject", "{partner}", no("unknown_placeholder", "{partner}"));
add("{partner} in recovery body refused", "recovery", "body", "{partner}", no("unknown_placeholder", "{partner}"));
add("{partner} in reminder greeting refused", "reminder", "greeting", "{partner}", no("unknown_placeholder", "{partner}"));
add("{Nome} refused (case matters)", "invite", "greeting", "Ciao {Nome},", no("unknown_placeholder", "{Nome}"));
add("{NOME} refused", "digest", "greeting", "{NOME}", no("unknown_placeholder", "{NOME}"));
add("{nmoe} refused", "invite", "body", "{nmoe}", no("unknown_placeholder", "{nmoe}"));
add("{link} refused", "invite", "body", "apri {link}", no("unknown_placeholder", "{link}"));
add("{} refused", "invite", "body", "a {} b", no("unknown_placeholder", "{}"));
add("{ nome } with spaces refused", "invite", "body", "{ nome }", no("unknown_placeholder", "{ nome }"));
add("first unknown wins", "invite", "body", "{nome} {x} {y}", no("unknown_placeholder", "{x}"));
add("lone { is text", "invite", "body", "a { b", ok("a { b"));
add("lone } is text", "invite", "body", "a } b", ok("a } b"));
add("unclosed {nome is text", "invite", "body", "{nome", ok("{nome"));
add("closed before opened is text", "invite", "body", "} {", ok("} {"));
add("{{nome}} holds a valid placeholder", "invite", "body", "{{nome}}", ok("{{nome}}"));
add("{nome}} is accepted", "invite", "body", "{nome}}", ok("{nome}}"));
add("{a{nome} holds a valid placeholder", "invite", "body", "{a{nome}", ok("{a{nome}"));
add("{a{b} holds {b}, unknown", "invite", "body", "{a{b}", no("unknown_placeholder", "{b}"));
add("{ and } on different lines is text", "invite", "body", "{\n}", ok("{\n}"));
add("{nome and } across a line break is text", "invite", "body", "x {nome\n} y", ok("x {nome\n} y"));
add("{ ... } across a line break with text is text", "invite", "body", "x{ \n z }y", ok("x{ \n z }y"));
add("an unknown placeholder on the next line is found", "invite", "body", "ok\n{x}", no("unknown_placeholder", "{x}"));
add("placeholders count in the limit (100 accepted)", "invite", "subject", `${"{partner}"}${"a".repeat(91)}`, ok(`{partner}${"a".repeat(91)}`));
add("placeholders count in the limit (101 refused)", "invite", "subject", `${"{partner}"}${"a".repeat(92)}`, no("too_long"));

// --- Several violations at once: the order of the reasons ------------------------------------------------
add("too long beats control", "invite", "subject", `\u0001${"a".repeat(100)}`, no("too_long"));
add("too long beats multi line", "invite", "subject", `a\n${"b".repeat(100)}`, no("too_long"));
add("too long beats web address", "invite", "greeting", `http://${"a".repeat(80)}`, no("too_long"));
add("too long beats placeholder", "invite", "body", `{x}${"a".repeat(1000)}`, no("too_long"));
add("control beats multi line", "invite", "greeting", "a\nb\u0001", no("control_char"));
add("control beats web address", "invite", "body", "http://\u0001", no("control_char"));
add("control beats placeholder", "invite", "body", "{x}\u007f", no("control_char"));
add("multi line beats web address", "invite", "subject", "a\nhttp://x", no("multi_line"));
add("multi line beats placeholder", "invite", "greeting", "{x}\na", no("multi_line"));
add("web address beats placeholder", "invite", "body", "{x} www.a", no("web_address"));
add("web address beats placeholder (reversed)", "invite", "body", "www.a {x}", no("web_address"));
add("body with LF and web address", "invite", "body", "riga\nhttps://x", no("web_address"));
add("body with LF is not multi line even with placeholder", "invite", "body", "{nome}\n{x}", no("unknown_placeholder", "{x}"));

// --- Very long inputs (about 200k): the rules must stay linear ---------------------------------------------
add("200k spaces then a (trim is linear)", "invite", "body", `${" ".repeat(200000)}a`, ok("a"));
add("200k spaces inside and at the edge", "invite", "body", `${" ".repeat(100000)}a${" ".repeat(100000)}b${" ".repeat(100000)}`, no("too_long"));
add("200k plain characters too long", "invite", "body", "a".repeat(200000), no("too_long"));

export const EMAIL_TEXT_CASES: readonly EmailTextCase[] = cases;
