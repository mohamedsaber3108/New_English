// Status badge for one row of GET /api/admin/engines: [tone, Arabic text]. Pure, so tests can run it in Node.
// Preview comes from the shared id list (the contract has no status field), not from the description text.
import {isPreviewEngine} from '../../server/engines/preview.js';

export const engineState = e => !e.enabled ? ['neutral', 'متوقف']
  : e.health?.last_error ? ['bad', 'متعطل جزئيًا']
  : isPreviewEngine(e.name) ? ['warn', 'تجريبي']
  : ['good', 'يعمل'];
