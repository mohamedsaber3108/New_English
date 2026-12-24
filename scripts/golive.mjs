// Helper of scripts/enable.sh and scripts/disable.sh (K7). It never prints a key.
//   ids | keys <id> | docs        lists for the shell and the docs
//   on <id> <file> / off <id> <file>   edits an env file; new key values come from GOLIVE_<NAME> in the environment
//   check <id> <on|off> <file>    the item's state in that file, and its self-test when it has one
import {readFileSync, writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import dotenv from 'dotenv';
import {GOLIVE_ITEMS, golive, itemState, editEnv, offChanges, selfTest, ownerDoc} from '../server/golive.js';

const [cmd, id, a, b] = process.argv.slice(2);
const stop = (msg, code = 1) => { console.error(msg); process.exit(code); };
if (cmd === 'ids') { console.log(GOLIVE_ITEMS.map(x => x.id).join(' ')); process.exit(0); }
if (cmd === 'docs') { process.stdout.write(ownerDoc()); process.exit(0); }
const item = golive(id);
if (!item) stop(`Unknown item "${id || ''}". Items: ${GOLIVE_ITEMS.map(x => x.id).join(' ')}`);
if (item.built === false) stop(`${id} is not ready yet: it is still being built.`);
const envOf = file => dotenv.parse(readFileSync(file));

if (cmd === 'keys') {
  // name|secret or plain|required or optional|has a value now|fallback|label
  const env = envOf(a);
  for (const k of item.keys || []) if (!k.generate) console.log([k.env, k.secret ? 'secret' : 'plain', k.optional ? 'optional' : 'required', env[k.env] ? 'has' : 'none', k.fallback || '', k.label].join('|'));
} else if (cmd === 'on') {
  const text = readFileSync(a, 'utf8'), env = envOf(a), changes = {...item.set};
  if (item.needs && !itemState(golive(item.needs), env).on) stop(`Turn on "${item.needs}" first.`);
  for (const k of item.keys || []) {
    const v = String(process.env['GOLIVE_' + k.env] || '').trim();
    if (v) changes[k.env] = v;
    else if (env[k.env]) continue;
    else if (k.generate) changes[k.env] = randomBytes(24).toString('hex');
    else if (!k.optional) stop(`${k.label} is missing. Nothing was changed.`);
  }
  writeFileSync(a, editEnv(text, changes));
} else if (cmd === 'off') {
  writeFileSync(a, editEnv(readFileSync(a, 'utf8'), offChanges(item)));
} else if (cmd === 'check') {
  const env = envOf(b), want = a === 'on';
  if (itemState(item, env).on !== want) stop(`FAIL: ${id} is not ${a}`);
  if (want && item.test && !process.env.GOLIVE_SKIP_TEST) {
    Object.assign(process.env, env);
    const r = await selfTest(item, {env, to: env.EMAIL_FROM?.replace(/^.*<|>.*$/g, '')});
    console.log(r.detail);
    if (!r.ok) stop(`FAIL: ${id} is switched on, but its test failed`);
  }
  console.log(`OK: ${id} is ${a}`);
  process.exit(0);
} else stop('Use: ids | keys | on | off | check | docs');
