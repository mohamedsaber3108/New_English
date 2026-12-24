import express from 'express';
import { WORD_ENTRIES } from './content/word-entries.js';

const router = express.Router();

// Simple dictionary using word-entries
router.get('/dictionary', (req, res) => {
  const { word } = req.query;
  
  if (!word || typeof word !== 'string') {
    return res.status(400).json({ error: 'Word required' });
  }

  const normalized = word.toLowerCase().trim();
  
  // Search in WORD_ENTRIES
  const entry = WORD_ENTRIES.find(e => {
    const w = e[1]?.toLowerCase();
    return w === normalized || 
           (e[4] && e[4].some(v => v?.toLowerCase().includes(normalized)));
  });

  if (!entry) {
    // Return generic response for unknown words
    return res.json({
      word: normalized,
      definition: null,
      arabic: null,
      example: null,
      partOfSpeech: null,
      phonetic: null,
      notFound: true
    });
  }

  // entry structure: E(word, type, level, meanings, examples, mistakes)
  const [wordEntry, type, level, meanings, examples] = entry;
  const meaning = meanings?.[0] || {};
  
  res.json({
    word: wordEntry,
    type,
    level,
    definition: meaning.en || null,
    arabic: meaning.ar || null,
    phonetic: `/${normalized}/`,
    partOfSpeech: type,
    example: examples?.[0] || null
  });
});

export { router as dictionaryRouter };