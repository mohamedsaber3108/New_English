// "Forward" arrows point the way the text reads: left in Arabic (right-to-left), right in English. The pages keep one
// component for both languages; the icon follows the language of the page on screen.
import React from 'react';
import {ArrowLeft, ArrowRight, ArrowUpLeft, ArrowUpRight} from 'lucide-react';
import {useLang} from './react.js';

export const Forward = props => { const lang = useLang(); return lang === 'ar' ? <ArrowLeft {...props}/> : <ArrowRight {...props}/>; };
export const ForwardUp = props => { const lang = useLang(); return lang === 'ar' ? <ArrowUpLeft {...props}/> : <ArrowUpRight {...props}/>; };
