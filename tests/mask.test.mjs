// SHC-7: the PII masker. Emails, Egyptian phones, national IDs and card-like numbers are masked in Latin and
// Arabic-Indic digits; ordinary numbers stay; any failure drops the text (fails closed).
import {MAX_LENGTH, MaskError, TOKENS, forLog, latinDigits, looksUnmasked, maskMessages, maskOrDrop, maskText} from '../server/mask.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const ar = s => s.replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);   // Arabic-Indic
const fa = s => s.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);   // Extended Arabic-Indic
const m = t => maskOrDrop(t).text;

console.log('-- digits');
ok(latinDigits('٠١٢٣٤٥٦٧٨٩ ۰۱۲۳۴۵۶۷۸۹') === '0123456789 0123456789', 'Arabic-Indic and Extended Arabic-Indic digits read as Latin');
ok(latinDigits('رقم ٠١٠').length === 'رقم ٠١٠'.length, 'normalising keeps the length, so positions match the original');

console.log('-- emails');
ok(m('write to me: sara.k+test@example.co.uk please') === 'write to me: [EMAIL] please', 'an email address is masked');
ok(m('بريدي ahmed_99@mail.com شكرًا') === 'بريدي [EMAIL] شكرًا', 'an email inside Arabic text is masked');
ok(m('a@b.co and c.d@e-f.org') === '[EMAIL] and [EMAIL]', 'two emails are both masked');

console.log('-- Egyptian phones');
const phones = ['01012345678', '011 2345 6789', '012-3456-7890', '015.1234.5678', '+201012345678', '+20 10 1234 5678', '00201112345678', '(010) 1234-5678', '0223456789', '03 4567890'];
for (const p of phones) {
  ok(m(`call ${p} now`) === `call ${TOKENS.phone} now`, `phone ${p} (Latin) is masked`);
  ok(m(`اتصل ${ar(p)} الآن`) === `اتصل ${TOKENS.phone} الآن`, `phone ${p} in Arabic-Indic digits is masked`);
}
ok(m(`رقمي ${fa('01098765432')}`) === `رقمي ${TOKENS.phone}`, 'a phone in Extended Arabic-Indic digits is masked');
ok(m('٠١٠1234٥٦٧٨') === TOKENS.phone, 'a phone with mixed Latin and Arabic-Indic digits is masked');
ok(m('01012345678 01112345678') === TOKENS.number, 'two phones run together are still masked (as one long number)');

console.log('-- national IDs and cards');
ok(m('ID 29901011234567') === 'ID [NATIONAL_ID]', 'a national ID (14 digits, century, valid date) is masked');
ok(m(`الرقم القومي ${ar('30512251234567')}`) === 'الرقم القومي [NATIONAL_ID]', 'a national ID in Arabic-Indic digits is masked');
ok(m('card 4111 1111 1111 1111 exp') === 'card [CARD] exp', 'a card number with spaces (Luhn valid) is masked');
ok(m(`بطاقة ${ar('5500-0000-0000-0004')}`) === 'بطاقة [CARD]', 'a card number in Arabic-Indic digits with dashes is masked');
ok(m('ref 1234567890123') === 'ref [NUMBER]', 'a long number that is not an ID, phone or card is still masked');
ok(m('order 987654321') === 'order [NUMBER]', 'any run of 9 or more digits is masked');

console.log('-- ordinary text stays');
for (const t of ['I paid 2,500 EGP in 2024.', 'The train leaves at 10:30 from platform 4.', 'Lesson 12, exercise 3b, score 87%.', 'سعر الباقة ٣٥٠ جنيه لمدة ٣ شهور', 'Room 1203, floor 12', 'version 1.2.3', 'Call me at 5 pm.']) {
  ok(m(t) === t, `left as it is: "${t}"`);
}
const r = maskText('mail a@b.co, phone 01012345678, card 4111111111111111');
ok(r.found.email === 1 && r.found.phone === 1 && r.found.card === 1, 'maskText reports what it masked (counts only, no values)');

console.log('-- fails closed');
for (const [input, why] of [[null, 'null'], [undefined, 'undefined'], [12345, 'a number'], [{toString: () => 'x@y.com'}, 'an object'], ['x'.repeat(MAX_LENGTH + 1), 'too long']]) {
  const d = maskOrDrop(input);
  ok(d.ok === false && d.text === null, `${why}: dropped, never passed through (${d.reason})`);
}
const boom = maskOrDrop('my mail is a@b.co', {mask: () => { throw new Error('bug'); }});
ok(boom.ok === false && boom.text === null && boom.reason === 'masker error', 'a masker that throws: the text is dropped');
const leaky = maskOrDrop('my mail is a@b.co', {mask: t => ({text: t, found: {}})});
ok(leaky.ok === false && leaky.text === null, 'a masker that returns the email unmasked: caught by the final check, dropped');
const leakyAr = maskOrDrop('x', {mask: () => ({text: 'رقمي ' + ar('01012345678'), found: {}})});
ok(leakyAr.ok === false, 'a result that still holds a phone in Arabic-Indic digits is dropped');
ok(maskOrDrop('x', {mask: () => null}).ok === false && maskOrDrop('x', {mask: () => ({text: 5})}).ok === false, 'a masker that returns nothing or not text: dropped');
ok(looksUnmasked('a@b.co') && looksUnmasked('١٢٣٤٥٦٧٨٩') && !looksUnmasked('price ٣٥٠'), 'the final check spots emails and long numbers in any digit script, not short numbers');

console.log('-- for AI messages and log lines');
const msgs = maskMessages([{role: 'system', content: 'You are a tutor.'}, {role: 'user', content: 'my number is ٠١٠١٢٣٤٥٦٧٨'}]);
ok(msgs[0].content === 'You are a tutor.' && msgs[1].content === 'my number is [PHONE]' && msgs[1].role === 'user', 'maskMessages masks every content and keeps the roles');
let threw = null; try { maskMessages([{role: 'user', content: 'hi'}, {role: 'user', content: null}]); } catch (e) { threw = e; }
ok(threw instanceof MaskError && threw.kind === 'mask_failed', 'one message that cannot be masked: the whole call throws (no mask, no send)');
threw = null; try { maskMessages('hi'); } catch (e) { threw = e; }
ok(threw instanceof MaskError, 'not a message list: throws');
ok(forLog('reach me on 01012345678') === 'reach me on [PHONE]' && forLog(null) === '[dropped]' && forLog('a@b.co', {mask: () => { throw new Error('x'); }}) === '[dropped]', 'forLog gives the masked text, or a fixed marker; never the original');

if (failures) { console.error(`\nmask tests FAILED (${failures}).`); process.exit(1); }
console.log('\nmask tests passed.');
