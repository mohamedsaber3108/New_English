// ADM-5 shared states for every admin screen: loading, empty, no permission, error (with retry) and stale data.
// Each says what is happening in words (never colour alone) and uses role=status / role=alert so screen readers hear it.
import React from 'react';
import {RefreshCw} from 'lucide-react';
import {t} from './i18n/index.js';

export function LoadingState({text = 'Loading…'}) {
  return <div className="ad-empty ad-state" role="status" aria-live="polite" data-state="loading">{text}</div>;
}
export function EmptyState({text = t('states.emptystate.1')}) {
  return <div className="ad-empty ad-state" data-state="empty">{text}</div>;
}
export function NoPermission({text = t('states.nopermission.1')}) {
  return <div className="ad-notice info ad-state" role="status" data-state="no-permission">{text}</div>;
}
export function ErrorState({message, onRetry}) {
  return <div className="ad-notice error ad-state" role="alert" data-state="error"><span>{t('states.errorstate.1')}{' '}<bdi>{message}</bdi></span>
    {onRetry && <button type="button" className="ad-btn ghost" onClick={onRetry}><RefreshCw size={14} aria-hidden="true"/>{' '}{t('states.errorstate.2')}</button>}</div>;
}
export function StaleState({loadedAt, onRefresh}) {
  const tv = new Date(loadedAt).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
  return <div className="ad-notice info ad-state" role="status" data-state="stale"><span>{t('states.stalestate.1')}{' '}{tv}{' '}{t('states.stalestate.2')}</span>
    {onRefresh && <button type="button" className="ad-btn ghost" onClick={onRefresh}><RefreshCw size={14} aria-hidden="true"/>{' '}{t('states.stalestate.3')}</button>}</div>;
}
