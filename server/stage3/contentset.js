// Practice content the team edits in Control Center, without a release: missions, seasons, the error bank and later sets.
// Each set starts from the items in the code; the team hides one, changes one or adds one. Only the changes are stored
// (app_meta "content_<set>"), so "Back to the original" is always possible. Learners read the merged list (cached 5 s).
const bad = (status, msg) => Object.assign(Error(msg), {status});
export const META = id => 'content_' + id;
export const ID_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;

export function createContentSets(repo, sets) {
  const cache = new Map();
  const spec = id => { if (!Object.hasOwn(sets, id)) throw bad(404, 'No content with that name.'); return sets[id]; };
  const stored = async (q, id) => (await repo.meta.get(q, META(id)))?.items || {};
  async function resolve(q, id) {
    const hit = cache.get(id); if (hit && Date.now() - hit.at < 5000) return hit.list;
    const s = spec(id), changes = await stored(q, id), list = [];
    for (const x of s.builtin) { const c = changes[x.id]; if (!c?.hidden) list.push(c?.item || x); }
    for (const [k, c] of Object.entries(changes)) if (!c.hidden && c.item && !s.builtin.some(x => x.id === k)) list.push(c.item);
    cache.set(id, {at: Date.now(), list}); return list;
  }
  // Everything the editor needs: each item, where it comes from and whether learners see it.
  async function forAdmin(q, id) {
    const s = spec(id), changes = await stored(q, id);
    return {set: id, name: s.name, note: s.note || '', fields: s.fields, blank: s.blank, items: [
      ...s.builtin.map(x => ({item: changes[x.id]?.item || x, builtin: true, changed: !!changes[x.id]?.item, hidden: !!changes[x.id]?.hidden})),
      ...Object.entries(changes).filter(([k, c]) => c.item && !s.builtin.some(x => x.id === k)).map(([, c]) => ({item: c.item, builtin: false, changed: false, hidden: !!c.hidden}))]};
  }
  async function change(db, id, itemId, fn, onSaved) {
    const s = spec(id);
    if (!ID_RE.test(itemId)) throw bad(400, 'id: small letters, digits and dashes.');
    await db.tx(async q => {
      await repo.lockMeta(q, META(id));
      const items = {...await stored(q, id)}, next = fn(items[itemId] || {}, s.builtin.some(x => x.id === itemId));
      if (next) items[itemId] = {...next, updatedAt: new Date().toISOString()}; else delete items[itemId];
      if (Object.keys(items).length > 300) throw bad(400, 'At most 300 changes in one set.');
      await repo.meta.set(q, META(id), {items});
      await onSaved?.(q);
    });
    cache.delete(id);
  }
  function save(db, id, item, {hidden = false} = {}, onSaved) {
    const s = spec(id), known = Object.fromEntries(s.fields.map(f => [f.key, item?.[f.key]]).filter(([, v]) => v !== undefined && v !== ''));
    const x = {...known, id: String(item?.id || '')};
    if (JSON.stringify(x).length > 30000) throw bad(400, 'This item is too large (30 KB at most).');
    const errors = s.validate(x); if (errors.length) throw Object.assign(bad(400, errors.slice(0, 4).join(' ')), {errors});
    return change(db, id, x.id, () => ({item: x, hidden: hidden === true}), onSaved);
  }
  const hide = (db, id, itemId, hidden, onSaved) => change(db, id, itemId, (c, builtin) => { if (!builtin && !c.item) throw bad(404, 'No item with that id.'); return hidden || c.item ? {...c, hidden} : null; }, onSaved);
  const reset = (db, id, itemId, onSaved) => change(db, id, itemId, c => { if (!c.item && !c.hidden) throw bad(404, 'Nothing to put back.'); return null; }, onSaved);
  return {resolve, forAdmin, save, hide, reset, list: () => Object.entries(sets).map(([id, s]) => ({id, name: s.name})), invalidate: () => cache.clear()};
}
