import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Gives every build its own service-worker cache name: $RELEASE_ID if set (e.g. the git sha), else the build time.
// Fails the build loudly if sw.js is missing or has no placeholder, so a release can never ship an unversioned worker.
const swRelease = () => ({
  name: 'sw-release',
  apply: 'build',
  closeBundle() {
    const file = fileURLToPath(new URL('./dist/sw.js', import.meta.url));
    let src; try { src = readFileSync(file, 'utf8'); } catch { throw new Error('sw-release: dist/sw.js is missing after the build'); }
    if (!src.includes('__BUILD_ID__')) throw new Error('sw-release: __BUILD_ID__ placeholder not found in dist/sw.js');
    const id = (process.env.RELEASE_ID || Date.now().toString(36)).replace(/[^A-Za-z0-9._-]/g, '');
    if (!id) throw new Error('sw-release: RELEASE_ID has no usable characters');
    writeFileSync(file, src.replaceAll('__BUILD_ID__', id));
  }
});

// SHC-5: ships the licence text of every credited package (the OFL fonts, Lucide) as dist/licenses/<id>.txt, copied
// byte for byte from node_modules/<package>/LICENSE. The list comes from the source registry; a missing file fails the build.
const shipLicenses = () => ({
  name: 'ship-licenses',
  apply: 'build',
  async closeBundle() {
    const {licenseFiles} = await import('./server/sources.js');
    const root = fileURLToPath(new URL('./', import.meta.url));
    mkdirSync(join(root, 'dist/licenses'), {recursive: true});
    for (const f of licenseFiles()) {
      let text; try { text = readFileSync(join(root, f.from)); } catch { throw new Error(`ship-licenses: ${f.from} is missing`); }
      writeFileSync(join(root, 'dist', f.to), text);
    }
  }
});

// C16: writes the offline lesson packs (public course content only, server/offlinePacks.js) as dist/packs/*.json.
const offlinePacks = () => ({
  name: 'offline-packs',
  apply: 'build',
  async closeBundle() {
    const {buildPacks} = await import('./server/offlinePacks.js');
    const dir = fileURLToPath(new URL('./dist/packs/', import.meta.url));
    mkdirSync(dir, {recursive: true});
    const {index, files} = buildPacks();
    for (const [name, pack] of Object.entries(files)) writeFileSync(join(dir, name), JSON.stringify(pack));
    writeFileSync(join(dir, 'index.json'), JSON.stringify(index));
  }
});

export default defineConfig({plugins:[react(),swRelease(),shipLicenses(),offlinePacks()],root:'client',build:{outDir:'../dist',emptyOutDir:true},server:{port:4173,allowedHosts:['terminal.local'],proxy:{'/api':{target:'http://localhost:4100',ws:true}}}});
