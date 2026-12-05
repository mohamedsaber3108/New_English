# CEFR-style level certificate (FEA-15)

`server/certificates.js` with migration `016_certificates.sql` (down file `016_certificates.down.sql`). It is **off
by default**: `CERTIFICATES=true` turns on the learner routes, the public check and the "My certificate" panel.

## Wording

The certificate states a **CEFR-style level**: our own estimate from the placement test on this platform. It says it
is not issued or approved by the Council of Europe. It never says "CEFR certified" (tested in the text, the pages and
this doc).

## Learner

- `POST /api/customer/certificates` with `{shareName}` issues a certificate from the learner's latest placement result
  (the overall level and, for a v2 result, the four skill levels). The same result and the same choice give back the
  same certificate; a newer result, or a changed name choice, issues a new number and revokes the old one ("replaced").
  No result yet: 409.
- Only a real placement test counts (`kind = 'placement'`, `repo.learning.latestPlacement`); an admin level override
  (`placement-override`) never makes or changes a certificate, so a learner with only an override gets 409.
- `GET /api/customer/certificates` lists the learner's own certificates.
- `GET /api/customer/certificates/:number/print` is the print page: the level, the skills, the date, the number, the
  QR code and the check address. The browser's **Save as PDF** makes the PDF; there is no PDF package and no paid
  service. Own learner only (another learner's number is 404), valid certificates only.
- The Progress page shows "My certificate" (`client/src/MyCertificate.jsx`) when `/api/health` says
  `certificates: true` and the learner is signed in, with the name choice and a link to the print page.
- The data export lists the learner's certificates.

## Public check: only the shared facts

- The number is random (`USL-` and four groups of four, 80 bits), not derived from the learner.
- The QR code holds only the check address with the number (`/verify/<number>`): no name, no level, no learner id.
- `GET /verify/:number` (page) and `GET /api/verify/:number` (JSON) show, for a valid certificate, only the level, the
  skill levels, the issue date and the number, and the name only if the learner chose to share it. An unknown, revoked
  or replaced number shows "not valid" and nothing else. Both are `no-store`, not indexed (`X-Robots-Tag` and a robots
  meta tag), and rate limited per address (60 per 10 minutes, `VERIFY_RATE_LIMIT`, own key prefix `verify:`).
- Names are escaped; numbers, dates and level codes sit in left-to-right spans inside the Arabic text.

## Admin: revoke and reissue

`POST /api/admin/certificates/:number/revoke` and `.../reissue` with `{reason, note?}`: `users.write`, a fresh
step-up, a reason from `issued-in-error`, `learner-request`, `misuse`, `other` (a 3-200 character note only with
`other`), and an audit row (`certificate_revoked` / `certificate_reissued`: who, the number, the reason). A revoked
number fails the check; a reissue gives a new number with the same facts.

## Learner-facing text (English and Arabic, for the judges)

25 strings.

| Key | English | Arabic |
|---|---|---|
| title | Certificate of English level | شهادة مستوى اللغة الإنجليزية |
| level | CEFR-style level: {level} | المستوى وفق نمط CEFR: {level} |
| basis | Based on the placement test on this platform. CEFR-style levels are our own estimate; this certificate is not issued or approved by the Council of Europe. | بناءً على اختبار تحديد المستوى في هذه المنصة. مستويات نمط CEFR تقدير منّا، ولا يصدر مجلس أوروبا هذه الشهادة ولا يعتمدها. |
| holder | Holder: {name} | صاحب الشهادة: {name} |
| issued | Issued on {date} | صدرت بتاريخ {date} |
| number | Certificate number: {number} | رقم الشهادة: {number} |
| verifyAt | Check this certificate at {url} | تحقّق من هذه الشهادة على {url} |
| skills | Skills | المهارات |
| print | Print or save as PDF | اطبع أو احفظ بصيغة PDF |
| verifyTitle | Certificate check | التحقق من الشهادة |
| valid | This certificate is valid. | هذه الشهادة صالحة. |
| notValid | This certificate number is not valid. It may have been revoked or replaced, or the number may be wrong. | رقم الشهادة هذا غير صالح. ربما أُلغيت الشهادة أو استُبدلت، أو أن الرقم غير صحيح. |
| shownOnly | This page shows only what the holder chose to share. | تعرض هذه الصفحة فقط ما اختار صاحب الشهادة مشاركته. |
| myCertificate | My certificate | شهادتي |
| intro | Get a certificate of your current CEFR-style level, with a number and a QR code anyone can check. | احصل على شهادة بمستواك الحالي وفق نمط CEFR، برقم ورمز QR يمكن لأي شخص التحقق منه. |
| get | Get my certificate | احصل على شهادتي |
| open | Open my certificate | افتح شهادتي |
| shareName | Show my name on the certificate and its check page | اعرض اسمي على الشهادة وعلى صفحة التحقق منها |
| privacy | The check page shows your level and the date. Your name appears only if you choose it here. Changing this choice gives a new number, and the old number stops working. | تعرض صفحة التحقق مستواك والتاريخ. لا يظهر اسمك إلا إذا اخترت ذلك هنا. تغيير هذا الاختيار يعطي رقمًا جديدًا، ويتوقف الرقم القديم عن العمل. |
| noResult | Take the placement test first to get a certificate. | أجرِ اختبار تحديد المستوى أولًا لتحصل على شهادة. |
| failed | The certificate is not available right now. Please try again. | الشهادة غير متاحة الآن. حاول مرة أخرى. |
| skillNames.Listening | Listening | الاستماع |
| skillNames.Reading | Reading | القراءة |
| skillNames.Grammar | Grammar | القواعد |
| skillNames.Vocabulary | Vocabulary | المفردات |
