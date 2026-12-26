// ADM-16 alert rules for the console inbox (GET /api/admin/notifications). Each rule says what it watches, when it
// fires, the impact and where to act (a console section). Rules are checked when the inbox is opened: a rule whose
// condition holds raises (or refreshes) its notification; one that clears resolves it. Titles and details are fixed
// text plus a count: never a name, email, phone, reference or message (no personal data). In-app only: nothing
// here sends email, WhatsApp or any other outside message.
import {fxAlertCount} from './fx.js';

export const WAIT_HOURS = 48, BACKUP_MAX_AGE_HOURS = 26;

// perm: who sees the notification (the permission of the section it links to); a list means any of them.
// actPerm: who may acknowledge or snooze it, the write permission of the thing it is about.
export const ALERT_RULES = [
  {id: 'backup', severity: 'high', perm: 'dashboard.read', actPerm: 'admins.write', link: 'overview',
    title: 'النسخ الاحتياطي يحتاج متابعة',
    what: 'حالة النسخ الاحتياطي التي يكتبها scripts/backup.sh.',
    when: `لا يوجد تقرير نسخ، أو فشلت آخر محاولة، أو مرت أكثر من ${BACKUP_MAX_AGE_HOURS} ساعة على آخر نسخة ناجحة.`,
    impact: 'إذا تعطل الخادم قد تضيع بيانات المتعلمين والطلبات منذ آخر نسخة.'},
  {id: 'config', severity: 'medium', perm: 'dashboard.read', actPerm: 'admins.write', link: 'overview',
    title: 'إعدادات الخادم تحتاج مراجعة',
    what: 'تنبيهات إعداد بيئة التشغيل (بدون أي قيمة سرية).',
    when: 'يوجد تنبيه إعداد واحد أو أكثر.',
    impact: 'قد تعمل خاصية بشكل غير آمن أو لا تعمل قبل الإطلاق.'},
  {id: 'ai_off', severity: 'medium', perm: 'dashboard.read', actPerm: 'ai.write', link: 'ai',
    title: 'الذكاء الاصطناعي المباشر موقوف',
    what: 'مفتاح إيقاف الذكاء الاصطناعي المباشر.',
    when: 'المفتاح على وضع الإيقاف.',
    impact: 'المدرب يرد برسالة توقف مؤقت والمشاهد تعمل بالوضع الموجّه لكل المتعلمين.'},
  {id: 'approvals', severity: 'medium', perm: ['orders.write', 'admins.write'], actPerm: ['orders.write', 'admins.write'], link: 'approvals',
    title: 'طلبات موافقة تنتظر مشرفًا ثانيًا',
    what: 'طلبات الاسترداد وتغييرات المشرفين التي تحتاج موافقة ثانية.',
    when: 'يوجد طلب موافقة معلق لم تنته مدته (٢٤ ساعة).',
    impact: 'الطلب لا يُنفذ حتى يوافق عليه مشرف آخر، وينتهي إن لم يُقرر خلال ٢٤ ساعة.'},
  {id: 'orders_waiting', severity: 'medium', perm: 'orders.read', actPerm: 'orders.write', link: 'orders',
    title: 'طلبات اشتراك تنتظر التواصل',
    what: 'طلبات الاشتراك بحالة «بانتظار تواصل الفريق».',
    when: `طلب واحد أو أكثر ينتظر منذ أكثر من ${WAIT_HOURS} ساعة.`,
    impact: 'متعلم طلب الاشتراك ولم يُفعّل بعد، وقد يترك المنصة.'},
  {id: 'tickets_waiting', severity: 'low', perm: 'support.read', actPerm: 'support.write', link: 'support',
    title: 'تذاكر دعم مفتوحة منذ مدة',
    what: 'تذاكر الدعم المفتوحة أو قيد المتابعة.',
    when: `تذكرة واحدة أو أكثر مفتوحة منذ أكثر من ${WAIT_HOURS} ساعة.`,
    impact: 'متعلمون ينتظرون ردًا.'},
  {id: 'fx_jump', severity: 'medium', perm: 'orders.read', actPerm: 'prices.write', link: 'prices',
    title: 'سعر صرف اتحرك أكتر من ١٠٪',
    what: 'أسعار الصرف اليومية للعملات غير الدولار والجنيه.',
    when: 'سعر عملة أو أكثر اتحرك أكتر من ١٠٪ عن آخر سعر سليم.',
    impact: 'آخر سعر سليم مستمر لحد ٧ أيام، وبعدها يظهر الدولار فقط. راجع العملة أو اكتب سعرًا يدويًا.'},
  {id: 'egp_review', severity: 'low', perm: 'orders.read', actPerm: 'prices.write', link: 'prices',
    title: 'راجع أسعار الجنيه',
    what: 'سعر الدولار مقابل الجنيه منذ آخر تغيير لأسعار الجنيه.',
    when: 'اتحرك أكتر من ١٥٪.',
    impact: 'سعر مصر بقى بعيد عن سعر الدولار. لا شيء يتغير وحده.'},
];
export const RULE_IDS = ALERT_RULES.map(r => r.id);
export const canSeeRule = (rule, can) => [].concat(rule.perm).some(p => can(p));
export const canActOnRule = (rule, can) => [].concat(rule.actPerm).some(p => can(p));

// The count each rule finds now (0 = condition clear). Reads only numbers and states, never personal data.
export async function evaluateRules({q, repo, readBackupStatus, configFindings, aiSwitch, now = Date.now()}) {
  const counts = await repo.alertCounts(q, {olderThan: new Date(now - WAIT_HOURS * 3600000).toISOString(), approvalsSince: now - 24 * 3600000});
  const b = await readBackupStatus();
  const lastOk = b.lastBackup?.result !== 'failed' && b.lastBackup?.at ? Date.parse(b.lastBackup.at) : 0;
  const backupBad = !b.configured || !!b.problem || b.lastAttempt?.result === 'failed' || now - lastOk > BACKUP_MAX_AGE_HOURS * 3600000;
  const live = aiSwitch ? await aiSwitch.state(q) : {off: false}; // through q: inside the inbox transaction, a second handle would wait on it
  const approvals = Object.values(counts.approvalsByKind).reduce((a, n) => a + n, 0);
  return {backup: backupBad ? 1 : 0, config: (configFindings() || []).length, ai_off: live.off ? 1 : 0,
    approvals, orders_waiting: counts.ordersWaiting, tickets_waiting: counts.ticketsWaiting, approvalsByKind: counts.approvalsByKind, ...await fxAlertCount(q, repo)};
}

// Snooze lengths the console offers; the server refuses anything else.
export const SNOOZE_HOURS = [1, 4, 24, 72];
