// ADM-5 shared states for every admin screen: loading, empty, no permission, error (with retry) and stale data.
// Each says what is happening in words (never colour alone) and uses role=status / role=alert so screen readers hear it.
import React from 'react';
import {RefreshCw} from 'lucide-react';

export function LoadingState({text = 'Loading…'}) {
  return <div className="ad-empty ad-state" role="status" aria-live="polite" data-state="loading">{text}</div>;
}
export function EmptyState({text = 'No results.'}) {
  return <div className="ad-empty ad-state" data-state="empty">{text}</div>;
}
export function NoPermission({text = 'Your role cannot open this section. Ask the owner for wider access if you need it.'}) {
  return <div className="ad-notice info ad-state" role="status" data-state="no-permission">{text}</div>;
}
export function ErrorState({message, onRetry}) {
  return <div className="ad-notice error ad-state" role="alert" data-state="error"><span>Could not load the data: <bdi>{message}</bdi></span>
    {onRetry && <button type="button" className="ad-btn ghost" onClick={onRetry}><RefreshCw size={14} aria-hidden="true"/> Try again</button>}</div>;
}
export function StaleState({loadedAt, onRefresh}) {
  const t = new Date(loadedAt).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
  return <div className="ad-notice info ad-state" role="status" data-state="stale"><span>This data is from {t} and may be out of date.</span>
    {onRefresh && <button type="button" className="ad-btn ghost" onClick={onRefresh}><RefreshCw size={14} aria-hidden="true"/> Refresh</button>}</div>;
}
