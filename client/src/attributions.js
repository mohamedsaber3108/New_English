// SHC-5: the only part of the source registry that ships to the browser: id, name and attribution of each shipped
// source that needs credit. The full registry is server/sources.js; tests/sources.test.mjs checks this list equals
// its attributions(). Edit the registry first, then copy the rows here.
export const ATTRIBUTIONS = [
  {id: 'font-dm-sans', name: 'DM Sans', attribution: 'DM Sans: Copyright 2014 The DM Sans Project Authors (https://github.com/googlefonts/dm-fonts). Licensed under the SIL Open Font License, Version 1.1.'},
  {id: 'font-ibm-plex-sans', name: 'IBM Plex Sans', attribution: 'IBM Plex Sans: Copyright 2019 IBM Corp. All rights reserved. Licensed under the SIL Open Font License, Version 1.1.'},
  {id: 'font-ibm-plex-sans-arabic', name: 'IBM Plex Sans Arabic', attribution: 'IBM Plex Sans Arabic: Copyright 2019 IBM Corp. All rights reserved. Licensed under the SIL Open Font License, Version 1.1.'},
  {id: 'icons-lucide', name: 'Lucide icons', attribution: 'Lucide icons: Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022. ISC License.'},
];
