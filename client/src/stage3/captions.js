// D21: the learner's caption choice for the scene player, kept on this device. Captions are on unless turned off.
// Anything else found in storage (a broken value, another shape, a blocked storage) falls back to the defaults.
// The storage is looked up inside try: in a browser that blocks storage, merely reading localStorage throws.
export const CAPS_KEY = 'usam.scene.captions';
export const DEFAULT_CAPS = Object.freeze({on: true, large: false});
const device = () => globalThis.localStorage;
export function readCaps(getStorage = device) {
  try { const v = JSON.parse(getStorage()?.getItem(CAPS_KEY) || 'null'); return {on: v?.on !== false, large: v?.large === true}; } catch { return {...DEFAULT_CAPS}; }
}
export function saveCaps(caps, getStorage = device) {
  const clean = {on: caps?.on !== false, large: caps?.large === true};
  try { getStorage()?.setItem(CAPS_KEY, JSON.stringify(clean)); } catch { /* private mode: the choice lasts for this visit */ }
  return clean;
}
