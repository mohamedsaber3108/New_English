// Coach errors in Arabic and English: every error answer of POST /api/coach carries errorAr, the paid gate in front of
// it carries errorEn next to its Arabic error, and the coach screen shows both (Arabic with lang="ar" dir="rtl").
// The paused 503 itself is checked against a running server in tests/ai-usage.test.mjs.
import {readFile} from 'node:fs/promises';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const index = await readFile(new URL('../server/index.js', import.meta.url), 'utf8');
const coach = index.slice(index.indexOf("app.post('/api/coach'"), index.indexOf('// Prometheus metrics'));
ok(coach.length > 200, 'the coach handler was found');
const answers = coach.match(/res\.status\((\d{3})\)\.json\(\{[^}]*\}/g) || [];
const ar = /[\u0600-\u06FF]/;
ok(answers.length >= 5 && answers.every(a => /errorAr:/.test(a)), `every error answer of the coach (${answers.length}: ${answers.map(a => a.match(/\d{3}/)[0]).join(', ')}) carries errorAr`);
ok(/errorAr:'[^']*[\u0600-\u06FF]/.test(coach) && (coach.match(/errorAr:'[^']+'/g) || []).every(s => ar.test(s)), 'the literal Arabic texts are Arabic');
ok(/paused=await aiPause\(\);if\(paused\)return res\.status\(503\)\.json\(\{error:paused\.en,errorAr:paused\.ar,paused:true\}/.test(coach) && /const p=await aiPause\(\)\|\|AI_PAUSED;return res\.status\(503\)\.json\(\{error:p\.en,errorAr:p\.ar,paused:true\}/.test(coach), 'paused: the route check and a switch-off during the call (switched_off from chat()) both answer the bilingual paused 503');
ok(/const AI_PAUSED=\{en:'[^']+',ar:'[^']*[\u0600-\u06FF][^']*'\}/.test(index), 'the paused text exists in English and Arabic');
const gate = index.slice(index.indexOf('const paid='), index.indexOf('\n', index.indexOf('errorEn:', index.indexOf('const paid=')) + 1) + 200);
ok((gate.match(/errorEn:'/g) || []).length === 2 && /المدرب المباشر متاح في باقة بلس/.test(gate), 'the paid gate (402) gives errorEn next to its Arabic error, and a Plus-only message for an Essential learner');

const main = await readFile(new URL('../client/src/main.jsx', import.meta.url), 'utf8');
const api = main.slice(main.indexOf('const api='), main.indexOf('const say='));
ok(/let d=\{\},parsed=true;try\{d=await r\.json\(\)\}catch\{parsed=false\}d=d&&typeof d==='object'\?d:\{\};if\(!r\.ok\|\|!parsed\)\{/.test(api), 'api(): a non-JSON answer (error or 200) throws the generic error in both languages; a JSON null or plain value is treated as {} so reading d.error never crashes');
ok(/this request already used one daily quota attempt \(aiQuota above\); it is not refunded\./.test(coach), 'the switched_off mapping says it costs one quota attempt (no refund)');
ok(/to change your plan\./.test(index), 'the Plus-only message says "to change your plan"');
ok(/const arOnly=\/\[\\u0600-\\u06FF\]\/\.test\(d\.error\|\|''\)/.test(api) && /e\.errorAr=d\.errorAr\|\|\(arOnly\?d\.error:''\)\|\|'حدث خطأ/.test(api) && /\(arOnly\?d\.errorEn:d\.error\)/.test(api), 'api(): errorAr is kept; an Arabic-only error becomes the Arabic line and errorEn the English line; a fallback exists in both languages');
const screen = main.slice(main.indexOf('function Coach('), main.indexOf('function ', main.indexOf('function Coach(') + 20));
ok(/catch\(e\)\{setError\(e\.message\);setErrorAr\(e\.errorAr\|\|''\);/.test(screen), 'the coach keeps both texts from the error');
ok(/\{error&&<div className="inline-error" role="alert"><span lang="en" dir="ltr">\{error\}<\/span>\{errorAr&&<span lang="ar" dir="rtl"[^>]*>\{errorAr\}<\/span>\}<\/div>\}/.test(screen), 'the coach shows the English line (lang="en" dir="ltr") and the Arabic line (lang="ar" dir="rtl") in one alert');

if (failures) { console.error(`\nCoach error tests FAILED (${failures}).`); process.exit(1); }
console.log('\nCoach error tests passed.');
