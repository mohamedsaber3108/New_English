// Deployed git revision (SEC-6). scripts/deploy.sh writes the commit sha to REVISION in the release directory (the app
// root). Read once at start-up: REVISION file first, then env APP_REVISION, else 'unknown'. Only a full 40-hex sha is
// accepted (anything else is ignored, so the value is always safe to print in JSON and metric labels). Never throws.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

const SHA = /^[0-9a-f]{40}$/;
const clean = v => { const s = String(v ?? '').trim().toLowerCase(); return SHA.test(s) ? s : null; };

export function readRevision({root, env = process.env, read = readFileSync} = {}) {
  let fromFile = null;
  try { if (root) fromFile = clean(read(join(root, 'REVISION'), 'utf8')); } catch {}
  return fromFile || clean(env.APP_REVISION) || 'unknown';
}
