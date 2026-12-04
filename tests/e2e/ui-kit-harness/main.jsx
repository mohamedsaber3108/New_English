// Test page for tests/e2e/ui-kit.e2e.mjs: mounts every kit component in a right-to-left page so a real browser can check
// them. It is test code (built into a temporary folder by the test), not a screen for users.
import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../../client/src/styles/motion-tokens.css';
import '../../../client/src/styles/tokens.css';
import {Button, Dialog, ToastProvider, useToast, Tabs, Select} from '../../../client/src/ui/index.js';

function App() {
  const [clicks, setClicks] = useState(0), [open, setOpen] = useState(false), [tab, setTab] = useState('a'), [level, setLevel] = useState('a1'), [loading, setLoading] = useState(false), [closed, setClosed] = useState(0);
  const toast = useToast();
  return <main style={{padding: 24, display: 'grid', gap: 16, color: 'var(--usam-color-text)', background: 'var(--usam-color-surface)', minHeight: '100vh'}}>
    <div style={{display: 'flex', gap: 8}}>
      <Button id="b-primary" variant="primary">حفظ</Button>
      <Button id="b-danger" variant="danger">حذف</Button>
      <Button id="b-load" variant="secondary" loading={loading} onClick={() => { setClicks(n => n + 1); setLoading(true); }}>إرسال</Button>
      <Button id="open-dialog" onClick={() => setOpen(true)}>افتح النافذة</Button>
    </div>
    <Dialog open={open} onClose={() => { setOpen(false); setClosed(n => n + 1); }} title="تأكيد الحذف" description="لا يمكن التراجع عن هذا." actions={<><Button id="d-cancel" onClick={() => setOpen(false)}>إلغاء</Button><Button id="d-ok" variant="danger" onClick={() => setOpen(false)}>حذف</Button></>}>
      <label>السبب <input id="d-reason" data-autofocus /></label>
      <p><a id="d-link" href="#x">تفاصيل</a></p>
    </Dialog>
    <p id="closed-count">{closed}</p>
    <p id="load-clicks">{clicks}</p>
    <Tabs label="الأقسام" value={tab} onChange={setTab} tabs={[{id: 'a', label: 'الأول', panel: <p>لوحة الأول</p>}, {id: 'b', label: 'الثاني', panel: <p>لوحة الثاني</p>}, {id: 'c', label: 'الثالث', panel: <p>لوحة الثالث</p>}]}/>
    <Select label="المستوى" value={level} onChange={e => setLevel(e.target.value)} options={[{value: 'a1', label: 'A1'}, {value: 'a2', label: 'A2'}, {value: 'b1', label: 'B1'}]} hint="اختر مستواك"/>
    <p id="level-out">{level}</p>
    <Select label="اللغة" placeholder="اختر" options={[{value: 'en', label: 'English'}]} error="هذا الحقل مطلوب"/>
    <div style={{display: 'flex', gap: 8}}>
      <Button id="t-info" onClick={() => toast.show('تم الحفظ', {kind: 'success', duration: 1200})}>إشعار</Button>
      <Button id="t-error" onClick={() => toast.show('فشل الحفظ', {kind: 'error', duration: 0})}>خطأ</Button>
      <Button id="t-many" onClick={() => { for (let i = 1; i <= 7; i++) toast.show('رسالة ' + i, {duration: 0}); }}>سبعة</Button>
    </div>
  </main>;
}
createRoot(document.getElementById('root')).render(<ToastProvider dir="rtl"><App/></ToastProvider>);
