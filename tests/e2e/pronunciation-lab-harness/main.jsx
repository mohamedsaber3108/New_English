// Test page for tests/e2e/pronunciation-lab.e2e.mjs: the lab component on its own.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {ConsentDialog} from '../../../client/src/voice/consentGate.jsx';
import PronunciationLab from '../../../client/src/PronunciationLab.jsx';

createRoot(document.getElementById('root')).render(<main><PronunciationLab/><ConsentDialog/></main>);
