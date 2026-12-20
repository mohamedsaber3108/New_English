// React side of the language store: a component that calls useLang() renders again when the active language changes.
import {useSyncExternalStore} from 'react';
import {subscribeLang, getActiveLang, DEFAULT_LANG} from './lang.js';

export const useLang = () => useSyncExternalStore(subscribeLang, getActiveLang, () => DEFAULT_LANG);
