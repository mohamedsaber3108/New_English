// The console's sections: id, English label (alias: the Arabic name, still found by the command palette search) and the permission (or any of a list) that opens each one, in the order the
// console shows them. A plain module (no JSX, no icons) so tests and the command palette can import the real list.
// Admin.jsx adds an icon to each entry by id. A new section is added here, in server/modules.js (the registry), and gets
// an icon in Admin.jsx; tests/admin-modules.test.mjs checks that they agree.
export const ADMIN_TABS = [
  {id: 'overview', label: 'Overview', alias: 'نظرة عامة', perm: 'dashboard.read'},
  {id: 'users', label: 'Learners', alias: 'المتعلمون', perm: 'users.read'},
  {id: 'learning', label: 'Learning quality', alias: 'جودة التعلّم', perm: 'users.read'},
  {id: 'winback', label: 'Win-back', alias: 'استعادة المتعلمين', perm: 'users.read'},
  {id: 'orders', label: 'Orders & subscriptions', alias: 'الطلبات والاشتراكات', perm: 'orders.read'},
  {id: 'prices', label: 'Prices & plans', alias: 'الأسعار والباقات', perm: 'orders.read'},
  {id: 'support', label: 'Support', alias: 'الدعم', perm: 'support.read'},
  {id: 'leads', label: 'Leads', alias: 'طلبات التواصل', perm: 'leads.read'},
  {id: 'audit', label: 'Audit log', alias: 'سجل التدقيق', perm: 'audit.read'},
  {id: 'ai', label: 'AI usage', alias: 'استخدام الذكاء الاصطناعي', perm: 'dashboard.read'},
  {id: 'inbox', label: 'Alerts inbox', alias: 'التنبيهات', perm: 'dashboard.read'},
  {id: 'admins', label: 'Admins & roles', alias: 'المشرفون والأدوار', perm: 'admins.read'},
  {id: 'settings', label: 'Settings & flags', alias: 'الإعدادات والمفاتيح', perm: 'admins.read'},
  {id: 'exports', label: 'Data export', alias: 'تصدير البيانات', perm: 'data.export'},
  {id: 'landing', label: 'Landing page text', alias: 'نصوص الصفحة الرئيسية', perm: 'content.write'},
  {id: 'control', label: 'Control Center', alias: 'مركز التحكم المحركات الأتمتة', perm: 'dashboard.read'},
  {id: 'approvals', label: 'Approvals', alias: 'طلبات الموافقة', perm: ['orders.write', 'admins.write']},
];
