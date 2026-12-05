// The console's sections: id, Arabic label and the permission (or any of a list) that opens each one, in the order the
// console shows them. A plain module (no JSX, no icons) so tests and the command palette can import the real list.
// Admin.jsx adds an icon to each entry by id. A new section is added here, in server/modules.js (the registry), and gets
// an icon in Admin.jsx; tests/admin-modules.test.mjs checks that they agree.
export const ADMIN_TABS = [
  {id: 'overview', label: 'نظرة عامة', perm: 'dashboard.read'},
  {id: 'users', label: 'المتعلمون', perm: 'users.read'},
  {id: 'learning', label: 'جودة التعلّم', perm: 'users.read'},
  {id: 'winback', label: 'استعادة المتعلمين', perm: 'users.read'},
  {id: 'orders', label: 'الطلبات والاشتراكات', perm: 'orders.read'},
  {id: 'prices', label: 'الأسعار والباقات', perm: 'orders.read'},
  {id: 'support', label: 'الدعم', perm: 'support.read'},
  {id: 'leads', label: 'طلبات التواصل', perm: 'leads.read'},
  {id: 'audit', label: 'سجل التدقيق', perm: 'audit.read'},
  {id: 'ai', label: 'استخدام الذكاء الاصطناعي', perm: 'dashboard.read'},
  {id: 'inbox', label: 'التنبيهات', perm: 'dashboard.read'},
  {id: 'admins', label: 'المشرفون والأدوار', perm: 'admins.read'},
  {id: 'settings', label: 'الإعدادات والمفاتيح', perm: 'admins.read'},
  {id: 'exports', label: 'تصدير البيانات', perm: 'data.export'},
  {id: 'landing', label: 'نصوص الصفحة الرئيسية', perm: 'content.write'},
  {id: 'approvals', label: 'طلبات الموافقة', perm: ['orders.write', 'admins.write']},
];
