// Step 2.3: the season certificate. A separate type from the level certificate: it names the season and the tasks done, and
// says plainly that it is not a level. The holder's name shows only to the holder (their own print), never on a shared link.
import {page, both, bothFilled, qrSvg, PRINT_SCRIPT_PATH} from './certificates.js';

export function seasonPage(c, {origin, mine}) {
  if (!c) return page('Season certificate', [both({en: 'Season certificate', ar: 'شهادة موسم'}, 'h1'), both({en: 'We did not find this certificate.', ar: 'لم نجد هذه الشهادة.'}, 'p', 'invalid')].join('\n'));
  const url = `${String(origin).replace(/\/+$/, '')}/season/${encodeURIComponent(c.number)}`;
  return page(`Season certificate ${c.number}`, [
    both({en: 'Season certificate', ar: 'شهادة موسم'}, 'h1'),
    mine && c.name ? bothFilled({en: 'Given to {name}', ar: 'مُنحت إلى {name}'}, {name: c.name}) : '',
    both({en: c.season.title, ar: c.season.titleAr || c.season.title}, 'p', 'level'),
    bothFilled({en: 'Finished {days} of {all} English tasks.', ar: 'أنهى {days} من {all} مهمة باللغة الإنجليزية.'}, {days: c.days, all: c.season.length}),
    bothFilled({en: 'Finished on {date}', ar: 'تاريخ الإنهاء: {date}'}, {date: c.finishedAt}),
    bothFilled({en: 'Number: {number}', ar: 'الرقم: {number}'}, {number: c.number}),
    `<div class="qr">${qrSvg(url)}</div>`,
    both({en: 'This is for taking part. It does not measure a level.', ar: 'هذه الشهادة للمشاركة، ولا تقيس مستوى.'}, 'p', 'muted'),
    mine ? `<div class="no-print"><button type="button" data-print><span lang="en">Print or save as PDF</span> · <span lang="ar" dir="rtl">اطبع أو احفظ PDF</span></button></div><script src="${PRINT_SCRIPT_PATH}" defer></script>` : '',
  ].join('\n'));
}
