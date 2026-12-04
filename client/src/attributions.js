// SHC-5: the only part of the source registry that ships to the browser: id, name, English and Arabic credit text, and
// the link to the licence text the build ships (dist/licenses/<id>.txt) for each shipped source that needs credit.
// The full registry is server/sources.js; tests/sources.test.mjs checks this list equals its attributions().
// Edit the registry first, then copy the rows here.
const OFL = 'Licensed under the SIL Open Font License, Version 1.1.';
const OFL_AR = 'مرخّص بموجب رخصة SIL المفتوحة للخطوط، الإصدار 1.1.';
export const ATTRIBUTIONS = [
  {id: 'font-dm-sans', name: 'DM Sans', attribution: `DM Sans: Copyright 2014 The DM Sans Project Authors (https://github.com/googlefonts/dm-fonts). ${OFL}`, attributionAr: `خط DM Sans: حقوق النشر 2014 لمؤلفي مشروع DM Sans. ${OFL_AR}`, license: '/licenses/font-dm-sans.txt'},
  {id: 'font-ibm-plex-sans', name: 'IBM Plex Sans', attribution: `IBM Plex Sans: Copyright 2019 IBM Corp. All rights reserved. ${OFL}`, attributionAr: `خط IBM Plex Sans: حقوق النشر 2019 لشركة IBM، جميع الحقوق محفوظة. ${OFL_AR}`, license: '/licenses/font-ibm-plex-sans.txt'},
  {id: 'font-ibm-plex-sans-arabic', name: 'IBM Plex Sans Arabic', attribution: `IBM Plex Sans Arabic: Copyright 2019 IBM Corp. All rights reserved. ${OFL}`, attributionAr: `خط IBM Plex Sans Arabic: حقوق النشر 2019 لشركة IBM، جميع الحقوق محفوظة. ${OFL_AR}`, license: '/licenses/font-ibm-plex-sans-arabic.txt'},
  {id: 'icons-lucide', name: 'Lucide icons', attribution: 'Lucide icons: Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022. ISC License.', attributionAr: 'أيقونات Lucide: حقوق النشر لمساهمي Lucide لعام 2022، وأجزاء منها لـ Cole Bemis من 2013 إلى 2022 ضمن مشروع Feather (رخصة MIT). مرخّصة بموجب رخصة ISC.', license: '/licenses/icons-lucide.txt'},
];
