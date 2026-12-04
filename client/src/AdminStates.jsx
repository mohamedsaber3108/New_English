// ADM-5 shared states for every admin screen: loading, empty, no permission, error (with retry) and stale data.
// Each says what is happening in words (never colour alone) and uses role=status / role=alert so screen readers hear it.
import React from 'react';
import {RefreshCw} from 'lucide-react';

export function LoadingState({text = 'جاري التحميل…'}) {
  return <div className="ad-empty ad-state" role="status" aria-live="polite" data-state="loading">{text}</div>;
}
export function EmptyState({text = 'لا توجد نتائج.'}) {
  return <div className="ad-empty ad-state" data-state="empty">{text}</div>;
}
export function NoPermission({text = 'دورك لا يسمح بعرض هذا القسم. اطلب من المالك صلاحية أوسع إن كنت تحتاجها.'}) {
  return <div className="ad-notice info ad-state" role="status" data-state="no-permission">{text}</div>;
}
export function ErrorState({message, onRetry}) {
  return <div className="ad-notice error ad-state" role="alert" data-state="error"><span>تعذر تحميل البيانات: <bdi>{message}</bdi></span>
    {onRetry && <button type="button" className="ad-btn ghost" onClick={onRetry}><RefreshCw size={14} aria-hidden="true"/> إعادة المحاولة</button>}</div>;
}
export function StaleState({loadedAt, onRefresh}) {
  const t = new Date(loadedAt).toLocaleTimeString('ar-EG', {hour: '2-digit', minute: '2-digit'});
  return <div className="ad-notice info ad-state" role="status" data-state="stale"><span>هذه البيانات من الساعة {t} وقد تكون قديمة.</span>
    {onRefresh && <button type="button" className="ad-btn ghost" onClick={onRefresh}><RefreshCw size={14} aria-hidden="true"/> تحديث</button>}</div>;
}
