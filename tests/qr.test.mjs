// ADM-4 hand-written QR encoder (client/src/qr.js): spec vectors, then an independent read-back of whole symbols.
// The read-back below does not reuse the encoder's helpers: it rebuilds the function-pattern map, walks the zig-zag,
// removes the mask named by the format bits, de-interleaves, checks every block's Reed-Solomon syndromes with its own
// GF(256) log tables, and parses the byte-mode segment back to text.
import {readFile} from 'node:fs/promises';
import {
  MAX_VERSION, alignmentPositions, byteCapacity, codewordsFor, dataCodewords, encodeQr, formatBits, gfMul,
  qrSvgPath, rawDataModules, rsDivisor, rsRemainder, versionBits,
} from '../client/src/qr.js';
import {newSecret, otpauthUri} from '../server/totp.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const hex = a => a.map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');

// ---- spec vectors (ISO/IEC 18004 Annex C/D/I)
const FORMAT_M = [0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0];
ok(FORMAT_M.every((v, m) => formatBits(m) === v), 'format info for level M, masks 0-7, equals the spec table (Annex C)');
ok(versionBits(7) === 0x07C94 && versionBits(10) === 0x0A4D3, 'version info: v7 = 0x07C94, v10 = 0x0A4D3 (Annex D)');
const specData = [0x10, 0x20, 0x0C, 0x56, 0x61, 0x80, 0xEC, 0x11, 0xEC, 0x11, 0xEC, 0x11, 0xEC, 0x11, 0xEC, 0x11];
ok(hex(rsRemainder(specData, rsDivisor(10))) === 'A5 24 D4 C1 ED 36 C7 87 2C 55', 'Reed-Solomon: "01234567" 1-M example gives the spec ECC A5 24 D4 C1 ED 36 C7 87 2C 55 (Annex I)');
ok(gfMul(0x80, 0x02) === 0x1D && gfMul(0, 0x53) === 0 && gfMul(1, 0x53) === 0x53, 'GF(256) multiply reduces by 0x11D');
ok([[1, 14], [2, 26], [3, 42], [4, 62], [5, 84], [10, 213]].every(([v, c]) => byteCapacity(v) === c), 'byte capacity at M: v1 14, v2 26, v3 42, v4 62, v5 84, v10 213 (Table 7)');
ok(rawDataModules(1) === 208 && dataCodewords(1) === 16 && dataCodewords(7) === 124 && dataCodewords(10) === 216, 'data codewords at M: v1 16, v7 124, v10 216');
ok(JSON.stringify(alignmentPositions(1)) === '[]' && JSON.stringify(alignmentPositions(2)) === '[6,18]' && JSON.stringify(alignmentPositions(7)) === '[6,22,38]' && JSON.stringify(alignmentPositions(10)) === '[6,28,50]', 'alignment centres: v2 [6,18], v7 [6,22,38], v10 [6,28,50] (Annex E)');
// By hand: "A" = mode 0100, count 00000001, byte 01000001, terminator 0000 -> 40 14 10, then pad EC 11 ... to 16.
ok(hex(codewordsFor([0x41], 1).slice(0, 16)) === '40 14 10 EC 11 EC 11 EC 11 EC 11 EC 11 EC 11 EC', 'data codewords for "A" at 1-M match the hand-computed bit stream');

// ---- independent read-back
const EXP = new Array(512), LOG = new Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const syndromesZero = (block, ecc) => {
  for (let i = 0; i < ecc; i++) { let s = 0; for (const c of block) s = mul(s, EXP[i]) ^ c; if (s) return false; }
  return true;
};
const BLOCKS_M = {1: [1, 10], 2: [1, 16], 3: [1, 26], 4: [2, 18], 5: [2, 24], 6: [4, 16], 7: [4, 18], 8: [4, 22], 9: [5, 22], 10: [5, 26]};
const MASK = [(i, j) => (i + j) % 2 === 0, i => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0, (i, j) => (((i * j) % 3) + ((i + j) % 2)) % 2 === 0]; // i = row, j = column

function readBack(q) {
  const {modules: m, size} = q, ver = (size - 17) / 4, problems = [];
  const at = (x, y) => m[y][x];
  // finder patterns with separators
  for (const [ox, oy] of [[0, 0], [size - 7, 0], [0, size - 7]]) {
    for (let y = -1; y <= 7; y++) for (let x = -1; x <= 7; x++) {
      const X = ox + x, Y = oy + y; if (X < 0 || Y < 0 || X >= size || Y >= size) continue;
      const ring = Math.min(x, y, 6 - x, 6 - y), want = ring === 0 || ring >= 2;
      if (at(X, Y) !== (x >= 0 && y >= 0 && x <= 6 && y <= 6 && want)) problems.push(`finder ${ox},${oy}`);
    }
  }
  for (let i = 8; i < size - 8; i++) if (at(i, 6) !== (i % 2 === 0) || at(6, i) !== (i % 2 === 0)) problems.push('timing');
  if (!at(8, size - 8)) problems.push('dark module');
  // format: copy 1 around the top-left finder, copy 2 split under top-right / beside bottom-left
  const f1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const f2 = [...Array.from({length: 8}, (_, i) => [size - 1 - i, 8]), ...Array.from({length: 7}, (_, i) => [8, size - 7 + i])];
  const word = cells => cells.reduce((a, [x, y], i) => a | ((at(x, y) ? 1 : 0) << i), 0);
  const fw1 = word(f1), fw2 = word(f2), mask = FORMAT_M.indexOf(fw1);
  if (fw1 !== fw2 || mask < 0) problems.push('format');
  // function-module map
  const fn = Array.from({length: size}, () => new Array(size).fill(false));
  const mark = (x0, y0, w, h) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < size && y < size) fn[y][x] = true; };
  mark(0, 0, 9, 9); mark(size - 8, 0, 8, 9); mark(0, size - 8, 9, 8); mark(6, 0, 1, size); mark(0, 6, size, 1);
  const al = ver === 1 ? [] : alignmentPositions(ver);
  const last = al[al.length - 1];
  for (const cy of al) for (const cx of al) {
    if ((cx === 6 && cy === 6) || (cx === 6 && cy === last) || (cx === last && cy === 6)) continue; // would overlap a finder
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (at(cx + dx, cy + dy) !== (Math.max(Math.abs(dx), Math.abs(dy)) !== 1)) problems.push('alignment');
    mark(cx - 2, cy - 2, 5, 5);
  }
  if (ver >= 7) {
    mark(size - 11, 0, 3, 6); mark(0, size - 11, 6, 3);
    let a = 0, b = 0;
    for (let i = 0; i < 18; i++) { a |= (at(size - 11 + (i % 3), Math.floor(i / 3)) ? 1 : 0) << i; b |= (at(Math.floor(i / 3), size - 11 + (i % 3)) ? 1 : 0) << i; }
    if (a !== versionBits(ver) || b !== versionBits(ver)) problems.push('version info');
  }
  // zig-zag read, upward first, two columns at a time from the right, skipping column 6
  const bits = [];
  for (let col = size - 1, up = true; col > 0; col -= 2, up = !up) {
    if (col === 6) col = 5;
    for (let k = 0; k < size; k++) {
      const y = up ? size - 1 - k : k;
      for (const x of [col, col - 1]) if (!fn[y][x]) bits.push((at(x, y) !== MASK[mask](y, x)) ? 1 : 0);
    }
  }
  const total = Math.floor(rawDataModules(ver) / 8), cw = [];
  for (let i = 0; i < total; i++) cw.push(bits.slice(i * 8, i * 8 + 8).reduce((a, b) => (a << 1) | b, 0));
  // de-interleave: data codewords column by column (short blocks end one earlier), then ECC column by column
  const [nb, ecc] = BLOCKS_M[ver], shortData = Math.floor(total / nb) - ecc, nShort = nb - (total % nb);
  const blocks = Array.from({length: nb}, (_, j) => ({data: [], len: shortData + (j < nShort ? 0 : 1)}));
  let k = 0;
  for (let i = 0; i <= shortData; i++) for (const b of blocks) if (i < b.len) b.data.push(cw[k++]);
  for (let i = 0; i < ecc; i++) for (const b of blocks) b.data.push(cw[k++]);
  if (!blocks.every(b => syndromesZero(b.data, ecc))) problems.push('reed-solomon');
  // byte-mode segment
  const data = blocks.flatMap(b => b.data.slice(0, b.len));
  const stream = data.flatMap(b => Array.from({length: 8}, (_, i) => (b >> (7 - i)) & 1));
  let p = 0; const take = n => { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | stream[p++]; return v; };
  if (take(4) !== 0b0100) problems.push('mode');
  const len = take(ver < 10 ? 8 : 16), out = [];
  for (let i = 0; i < len; i++) out.push(take(8));
  return {problems, mask, text: new TextDecoder('utf-8', {fatal: true}).decode(Uint8Array.from(out))};
}

// The real URI shape from the server (32-character secret, as newSecret() makes): 147 bytes -> version 8.
const uri = otpauthUri({secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', account: 'admin@example.com'});
const longUri = otpauthUri({secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', account: 'a.very.long.administrator.name@department.example.org'});
ok(uri.length === 147 && newSecret().length === 32, 'otpauth URI for a 32-character secret is 147 bytes');
const cases = [
  ['A', 1], ['01234567', 1], ['x'.repeat(14), 1], ['x'.repeat(15), 2], ['مرحبا بالعالم', 2],
  ['y'.repeat(62), 4], ['z'.repeat(63), 5], ['q'.repeat(150), 8], [uri, 8], [longUri, 10], ['w'.repeat(213), 10],
];
for (const [text, wantVer] of cases) {
  const q = encodeQr(text), r = readBack(q);
  ok(q.version === wantVer && q.size === wantVer * 4 + 17 && r.problems.length === 0 && r.text === text && r.mask === q.mask,
    `${JSON.stringify(text.length > 24 ? text.slice(0, 24) + '...' : text)} -> v${q.version} mask ${q.mask}: structure, format, ECC and text read back${r.problems.length ? ' [' + [...new Set(r.problems)].join(', ') + ']' : ''}`);
}
const all = Array.from({length: 8}, (_, m) => readBack(encodeQr(uri, {mask: m})));
ok(all.every((r, m) => r.mask === m && r.problems.length === 0 && r.text === uri), 'the otpauth URI reads back under each of the 8 masks');
const auto = encodeQr(uri);
ok(all.length === 8 && Array.from({length: 8}, (_, m) => encodeQr(uri, {mask: m}).score).every(s => s >= auto.score), 'automatic mask choice has the lowest penalty');
let err = null; try { encodeQr('w'.repeat(214)); } catch (e) { err = e; }
ok(err instanceof RangeError && MAX_VERSION === 10, 'more than 213 bytes: RangeError (versions 1-10 only)');
const path = qrSvgPath([[true, false], [false, true]]);
ok(path === 'M4 4h1v1h-1zM5 5h1v1h-1z', 'SVG path: one unit square per dark module, offset by the 4-module quiet zone');

// ---- the admin screen uses it without logging or sending the secret
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
ok(/from '\.\/qr\.js'/.test(jsx) && /encodeQr\(/.test(jsx) && /role="img"/.test(jsx) && /aria-label="QR code/.test(jsx), 'Admin MFA setup renders the QR as an SVG image with an English label');
ok(!/console\.\w+\([^)]*(secret|otpauth)/i.test(jsx), 'no console call near the secret or the otpauth URI');
ok(/ad-secret/.test(jsx) && /setup\.otpauthUri/.test(jsx), 'the text secret and the otpauth link stay as the fallback');

if (failures) { console.error(`\nQR tests FAILED (${failures}).`); process.exit(1); }
console.log('\nQR tests passed.');
