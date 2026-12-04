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

Digits may be Latin, Arabic-Indic (`٠-٩`) or Extended Arabic-Indic (`۰-۹`), mixed, with up to two spaces, dots,
dashes or brackets between them (`(010) 1234-5678`, `٠١٠ ١٢٣٤ ٥٦٧٨`). Shorter numbers stay: prices, years, times,
lesson and room numbers.

## Fails closed

| Function | On success | When it cannot mask |
|---|---|---|
| `maskOrDrop(text)` | `{ok: true, text, found}` (`found` = counts per kind, no values) | `{ok: false, text: null, reason}` |
| `maskMessages(messages)` | the messages with every `content` masked | throws `MaskError` (`kind: 'mask_failed'`): no mask, no send |
| `forLog(text)` | the masked text | `'[dropped]'` |

It cannot mask when the input is not a string, is longer than 20,000 characters, the masker throws, or the result still
looks unmasked (an email shape or a run of 9+ digits in any script). That last check catches a masker bug as well.

## Not wired yet

The module is not called from `server/ai.js` or the log helper yet. It goes into the AI path after the provider
adapter (row 42, `english/feat-provider-adapter`) is merged: the adapter will call `maskMessages()` before each
provider call and treat `MaskError` like any other refusal (the route falls back to the guided scene). Log fields that
may hold learner text go through `forLog()`.

## Limits

- A landline written without its area code (`2345 6789`) is not masked: 8 digits, no trunk. Numbers of 9+ digits are
  masked anyway.
- Names, street addresses and phone numbers of other countries with fewer than 9 digits are not detected.
- Spelled-out numbers ("zero one zero ...") and emails written with "at" and "dot" are not detected.
