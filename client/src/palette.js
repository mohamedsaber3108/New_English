// ADM-18 command palette (Ctrl+K / Cmd+K), pure part: the entries a role may see, and Arabic-aware search.
// The component lives in AdminPalette.jsx. An entry is a section (one per visible tab) or a common action that
// opens a section; nothing is shown for a section the role cannot open, and an action that needs a write
// permission is shown only to a role that has it.

// Common actions: each opens a section. perm: the extra permission the action itself needs (none = the section's).
export const ACTIONS = [
  {id: 'find-learner', tab: 'users', label: 'ابحث عن متعلم', keywords: 'بحث بريد هاتف learner user search email'},
  {id: 'activate-payment', tab: 'orders', perm: 'orders.write', label: 'فعّل دفعًا يدويًا', keywords: 'تفعيل طلب دفع تحويل order payment activate'},
  {id: 'refund', tab: 'orders', perm: 'orders.write', label: 'سجّل استردادًا', keywords: 'استرداد رد مبلغ refund'},
  {id: 'open-tickets', tab: 'support', label: 'تذاكر الدعم المفتوحة', keywords: 'تذكرة دعم مساعدة ticket support'},
  {id: 'new-leads', tab: 'leads', label: 'طلبات التواصل الجديدة', keywords: 'تواصل عملاء محتملين lead contact'},
  {id: 'ai-switch', tab: 'ai', perm: 'ai.write', label: 'أوقف أو شغّل الذكاء الاصطناعي المباشر', keywords: 'ايقاف تشغيل مفتاح ذكاء اصطناعي kill switch ai'},
  {id: 'verify-audit', tab: 'audit', label: 'تحقق من سجل التدقيق', keywords: 'تدقيق سجل سلسلة audit verify chain'},
  {id: 'add-admin', tab: 'admins', perm: 'admins.write', label: 'أضف مشرفًا', keywords: 'مشرف ادارة دور admin role add'},
  {id: 'pending-approvals', tab: 'approvals', label: 'راجع طلبات الموافقة', keywords: 'موافقة اعتماد approval review'},
];

// Arabic search: no diacritics or tatweel, one form of alef, ya and ta marbuta, Arabic-Indic digits as 0-9, lower case.
export function normalize(s) {
  return String(s || '').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660))
    .replace(/\s+/g, ' ').trim();
}

// tabs: the sections this role may open ({id, label}); perms: its permissions.
export function paletteEntries(tabs, perms = []) {
  const open = new Set(tabs.map(t => t.id));
  const sections = tabs.map(t => ({id: 'tab:' + t.id, kind: 'section', tab: t.id, label: t.label, alias: t.alias || '', keywords: t.id}));
  const actions = ACTIONS.filter(a => open.has(a.tab) && (!a.perm || perms.includes(a.perm))).map(a => ({...a, id: 'action:' + a.id, kind: 'action'}));
  return [...sections, ...actions];
}

// Every word of the query must appear in the label or the keywords; a label match ranks first. Empty query: all.
export function search(entries, query) {
  const words = normalize(query).split(' ').filter(Boolean);
  if (!words.length) return entries;
  const scored = [];
  for (const e of entries) {
    const label = normalize(e.label), alias = normalize(e.alias), all = label + ' ' + alias + ' ' + normalize(e.keywords);
    if (!words.every(w => all.includes(w))) continue;
    const rank = l => l && l.startsWith(words[0]) ? 0 : l && words.every(w => l.includes(w)) ? 1 : 2;
    scored.push({e, score: Math.min(rank(label), rank(alias))});
  }
  return scored.sort((a, b) => a.score - b.score).map(x => x.e);
}

// Cmd+K on macOS only, Ctrl+K elsewhere only (Ctrl+K on a Mac is a text-editing key, Win+K is the system's).
// The letter is e.key; the physical key (e.code 'KeyK') is used only when e.key is not a Latin letter, so an Arabic
// layout still works while Dvorak or Colemak users press the key labelled K, not the one in the K position.
export const isMacPlatform = (nav = globalThis.navigator) => /mac|iphone|ipad/i.test(nav?.userAgentData?.platform || nav?.platform || '');
export function isPaletteKey(e, mac = isMacPlatform()) {
  if (e.altKey || e.shiftKey || (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey)) return false;
  const key = String(e.key || '');
  return /^[a-z]$/i.test(key) ? key.toLowerCase() === 'k' : e.code === 'KeyK';
}
