import { retailRequest } from './retail.js?v=instant-1';

const listeners = new Set();
let snapshot;
let request;
let timer;

export function refreshLiveCatalogue() {
  if (request) return request;
  const query = snapshot?.revision ? '?revision=' + encodeURIComponent(snapshot.revision) : '';
  request = retailRequest('catalogue' + query, undefined, 5000).then(next => {
    if (next.unchanged && snapshot) return snapshot;
    if (!Array.isArray(next.catalogue ?? next.items) || !Array.isArray(next.branches))
      throw new Error('Catalogue is unavailable.');
    snapshot = next;
    for (const listener of listeners) listener(snapshot);
    return snapshot;
  }).finally(() => { request = undefined; });
  return request;
}

function refreshVisible() {
  if (document.visibilityState === 'visible') void refreshLiveCatalogue().catch(() => {});
}

function stopWatching() {
  if (!timer) return;
  clearInterval(timer);
  timer = undefined;
  document.removeEventListener('visibilitychange', refreshVisible);
  window.removeEventListener('focus', refreshVisible);
}

export function watchLiveCatalogue(listener) {
  listeners.add(listener);
  if (snapshot) listener(snapshot);
  if (!timer) {
    timer = setInterval(refreshVisible, 15000);
    document.addEventListener('visibilitychange', refreshVisible);
    window.addEventListener('focus', refreshVisible);
    window.addEventListener('pagehide', event => { if (!event.persisted) stopWatching(); });
  }
  refreshVisible();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) stopWatching();
  };
}

export function mergeLiveCatalogue(base, live) {
  if (!live) return base;
  const entries = new Map(base.entries);
  const hidden = new Set(live.hidden ?? []);
  const items = new Map(base.items.map(item => [item.id, item]).filter(([id]) => !hidden.has(id)));
  for (const product of live.catalogue ?? live.items) {
    const original = items.get(product.id);
    const online = product.online ?? !live.catalogue;
    items.set(product.id, {
      ...original, ...product, retailPickup: online, searchText: product.description ?? original?.searchText ?? '',
      hasPage: product.hasPage ?? Boolean(original),
    });
    entries.set(product.id, {
      live: true, pickup: online,
      prices: Object.fromEntries(live.branches.map(branch => [branch.id, branch.stock[product.id]?.price ?? null])),
      stock: Object.fromEntries(live.branches.map(branch => [branch.id, branch.stock[product.id]?.quantity ?? null])),
    });
  }
  for (const id of hidden) entries.delete(id);
  return { ...base, items: [...items.values()], entries, availabilityUnavailable: false };
}

export function productLink(item) {
  const id = encodeURIComponent(item.id);
  return new URL(item.hasPage === false ? '../shop/?product=' + id : '../products/' + id + '.html', import.meta.url);
}
