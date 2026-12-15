// Upgrade 18: a light device. Data saver on, a slow connection (2G/3G), or 2 GB of memory or less: no ambient canvas,
// and full motion drops to subtle.
export const lightDevice = (nav = globalThis.navigator) => {
  const c = nav?.connection;
  return !!(c?.saveData || ['slow-2g', '2g', '3g'].includes(c?.effectiveType) || (typeof nav?.deviceMemory === 'number' && nav.deviceMemory <= 2));
};
