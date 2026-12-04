// SHC-8: English, the first language pack. It declares where the English content already lives and how to load it;
// nothing is moved. The metadata comes from the existing `packs.en` in server/engine.js (one source).
import {readFile} from 'node:fs/promises';
import {packs, getAssessment} from '../engine.js';
import {units, scenarios} from '../../client/src/data.js';

const meta = packs.en;
const root = new URL('../../', import.meta.url);

export const englishPack = {
  code: 'en',
  locale: meta.locale,
  dir: 'ltr',
  script: 'Latn',
  cefr: meta.cefr,
  tts: {locale: meta.ttsLocale, engine: 'browser'},
  stt: {locale: meta.sttLocale, engine: 'browser'},
  phonology: meta.phonology,
  contentVersion: meta.contentVersion,
  parts: {
    // units and guided scenes (curriculum units entered in the console live in the database, migration 010)
    lessons: {source: 'client/src/data.js (units, scenarios)', load: async () => ({units, scenarios})},
    // the target words of the guided scenes
    vocabulary: {source: 'client/src/data.js (scenarios[].words)', load: async () => ({words: scenarios.flatMap(s => s.words || [])})},
    // no recorded audio: read-aloud is the browser's speech synthesis in the pack's locale
    audio: {source: 'browser speech synthesis (Web Speech API)', load: async () => ({kind: 'tts', locale: meta.ttsLocale})},
    // the system prompts of the two AI features, written in server/index.js
    prompts: {source: 'server/index.js', load: async () => {
      const src = await readFile(new URL('server/index.js', root), 'utf8');
      const has = (feature, marker) => src.includes(`feature:'${feature}'`) && src.includes(marker);
      return {features: [
        {feature: 'coach', source: 'server/index.js', found: has('coach', 'You are a warm, rigorous English tutor')},
        {feature: 'simulation', source: 'server/index.js', found: has('simulation', 'in a language-learning simulation')},
      ]};
    }},
    // the starting check (the answer key stays in engine.js and is not part of what is loaded here)
    placement: {source: 'server/engine.js (getAssessment)', load: async () => ({questions: getAssessment()})},
  },
};
