// English texts of the "Offline lessons" panel (client/src/offline/OfflinePacks.jsx, owned by Claude). The keys are ready; the panel
// switches to t() on its own side. Each text is exactly what the panel shows today. Variables: {v0}, {v1}, {v2} in the order of the call.
// English only: the workspace is always English, the Arabic table has none of these keys.
export const offlineEn = {
  'offline.panel.title': 'Offline lessons',
  'offline.panel.intro': 'Save a pack on this device. With no internet, open the site and you can still have the conversations and read the texts. What you finish offline is added to your progress the next time you are online.',
  'offline.panel.unsupported': 'This browser cannot save lessons for offline use.',
  'offline.panel.loading': 'Loading packs…',
  'offline.panel.counts': '{v0} conversations, {v1} texts, {v2}.', // v0 = situations, v1 = texts, v2 = size such as "12 KB"
  'offline.panel.kb': '{v0} KB',
  'offline.panel.saved_label': '{v0} is saved', // v0 = pack title (screen-reader name of the "Saved" badge)
  'offline.panel.saved': 'Saved',
  'offline.panel.update': 'Update',
  'offline.panel.save': 'Save offline',
  'offline.panel.remove': 'Remove',
  'offline.panel.done_saved': '{v0} is saved on this device.',
  'offline.panel.done_removed': '{v0} was removed from this device.',
  'offline.panel.error': 'Something went wrong. Try again.',
};
