# PII masker (SHC-7)

`server/mask.js` masks personal data in text before it goes to an AI provider or a log line. It is rule-based (no
model, no package) and **fails closed**: when it cannot mask, the text is dropped, never passed through.

## What it masks

| Kind | Rule | Replaced by |
|---|---|---|
| Email | `name@domain.tld` | `[EMAIL]` |
| Egyptian phone | mobile `010`, `011`, `012`, `015` + 8 digits; Cairo or Alexandria landline `02` / `03` + 7 or 8 digits; with the trunk `0` or `+20` / `0020` / `20` | `[PHONE]` |
| National ID | 14 digits: century `2` or `3`, a valid `YYMMDD`, then 7 digits | `[NATIONAL_ID]` |
| Card-like number | 13 to 19 digits that pass the Luhn check | `[CARD]` |
| Any other long number | 9 or more digits that match none of the above | `[NUMBER]` |

Before the search the masker makes a normalised copy: format characters (`\p{Cf}`: RLM, LRM, ALM U+061C, zero-width
joiners) are removed and every decimal digit (`\p{Nd}`: Arabic-Indic `٠-٩`, Extended Arabic-Indic `۰-۹`, fullwidth
`０-９`, Devanagari and the rest) becomes ASCII. Every other non-ASCII character is NFKC-folded: the fullwidth
at-sign `＠` and the small `﹫` become `@`, fullwidth letters become ASCII, and circled or superscript digits
(category `\p{No}`: `①`, `²`, `⑩`) become ASCII digits. Matches found in the copy are replaced in the original.

Between digit groups, any number of separators is allowed: any whitespace (also NBSP U+00A0, thin space U+2009,
narrow no-break space U+202F, tabs and newlines), any dash (hyphen, non-breaking hyphen, en and em dash, minus sign),
`.` `/` `_` `,` `،` `؛` `٫` `٬` `(` `)`, and `+` `*` `=` `×` `÷` (so a maths line such as `3*3=9, 7*7=49, 11*11=121` is
masked as `[NUMBER]` instead of being dropped by the final check, which stays a backstop). Examples: `(010) 1234-5678`, `٠١٠ ١٢٣٤ ٥٦٧٨`, `010‏1234‏5678` (with RLMs).

Shorter numbers stay: prices, years, clock times, lesson and room numbers, as long as words stand between them. A
**list of short numbers joined only by separators** (`1, 2, 3, 4, 5, 6, 7, 8, 9`) counts as one run, and 9 or more
digits are masked as `[NUMBER]`. So are dates followed by more numbers (`04/12/2024 10`).

Emails are bounded: a local part of 1 to 64 characters, at most 10 domain labels of up to 63, a top-level domain of 2
to 24 letters. With the 20,000-character cap, every input finishes fast: the tests time 20,000 letters, 10,000 `@`
signs, a 20,000-character dotted domain, long separator runs, 20,000 characters of Arabic with Arabic-Indic digits and
20,000 fullwidth letters, each under a 500 ms bound (typical runs take under 25 ms; the bound leaves room for a loaded
CI machine).

## Fails closed

| Function | On success | When it cannot mask |
|---|---|---|
| `maskOrDrop(text)` | `{ok: true, text, found}` (`found` = counts per kind, no values) | `{ok: false, text: null, reason}` |
| `maskMessages(messages)` | the messages with every `content` masked | throws `MaskError` (`kind: 'mask_failed'`): no mask, no send |
| `forLog(text)` | the masked text | `'[dropped]'` |

It cannot mask when the input is not a string, is longer than 20,000 characters, the masker throws, or the result still
looks unmasked. That final check is broader than the masker, so it catches what the masker missed: after the same
normalising, any email shape (letters of any script), or 9+ digits joined by any characters that are not letters,
digits or a colon (`#`, `;`, quotes, ideographic spaces and all the masker's separators; colons are left out so clock
times do not join). It also counts any number character NFKC leaves alone (other `\p{No}` and `\p{Nl}`) as a digit,
and the at-sign look-alikes as `@`.

`maskMessages()` masks each message's `content` and, when present, its `name`.

## Not wired yet

The module is not called from `server/ai.js` or the log helper yet. It goes into the AI path after the provider
adapter (row 42, `english/feat-provider-adapter`) is merged: the adapter will call `maskMessages()` before each
provider call and treat `MaskError` like any other refusal (the route falls back to the guided scene). Log fields that
may hold learner text go through `forLog()`.

**When it is wired into `ai.js`, every message field must be masked**, not only `content` and `name`. Today
`maskMessages()` copies any other field (for example `tool_calls` arguments) unchanged, and array `content` (parts)
throws, which is safe. Before any such field is sent, either mask each text value in it or strip the field. The
injectable `mask` option exists on `maskOrDrop()` only, for tests; `maskMessages()` and `forLog()` take no options.

## Limits

Not covered (kept in step with `server/mask.js`):

- A landline written without its area code (`2345 6789`): 8 digits, no trunk. Numbers of 9+ digits are masked anyway.
- Digit groups split by letters or by a colon (`010 then 1234 then 5678`, `010:1234:5678`): each group is too short.
- Phone numbers of other countries with fewer than 9 digits.
- Names and street addresses.
- Spelled-out numbers ("zero one zero ...") and emails written with "at" and "dot".
- Email addresses with non-Latin letters (`ahmed@مثال.مصر`) are not masked by the masker; the final check catches them,
  so such text is dropped rather than sent.
