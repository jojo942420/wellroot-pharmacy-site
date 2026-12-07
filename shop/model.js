export const branches = { klagon: 'Klagon, Tema', tamale: 'Tamale' };
export const money = new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS' });
export const branchKeys = Object.keys(branches);

function quantity(value) {
  return Number.isInteger(value) && value >= 0 && value <= 9999 ? value : null;
}

export function readEntry(item, value = {}) {
  value = value && typeof value === 'object' ? value : {};
  return {
    pricePesewas: Number.isInteger(value.pricePesewas) && value.pricePesewas > 0 && value.pricePesewas <= 10000000
      ? value.pricePesewas : null,
    stock: Object.fromEntries(branchKeys.map(branch => [branch, quantity(value.stock?.[branch])])),
    pickup: item.retailPickup === true && value.pickup === true,
  };
}

export function canRequest(item, entry, branch) {
  return item.retailPickup === true && entry.pickup && entry.pricePesewas !== null && entry.stock[branch] > 0;
}

async function fetchJson(path) {
  const response = await fetch(new URL(path, import.meta.url), { cache: 'no-cache' });
  if (!response.ok) throw new Error('The catalogue could not be loaded.');
  return response.json();
}

export async function loadCatalogue() {
  const [items, source] = await Promise.all([fetchJson('catalog.json'), fetchJson('availability.json')]);
  if (!Array.isArray(items) || !source || typeof source !== 'object' || Array.isArray(source)) {
    throw new Error('The catalogue data is invalid.');
  }
  return { items, entries: new Map(items.map(item => [item.id, readEntry(item, source[item.id])])) };
}

export function node(tag, label, className) {
  const el = document.createElement(tag);
  if (label) el.textContent = label;
  if (className) el.className = className;
  return el;
}

export function matches(item, value) {
  return value.toLocaleLowerCase().trim().split(/\s+/).every(term =>
    (item.name + ' ' + item.category + ' ' + item.searchText).toLocaleLowerCase().includes(term)
  );
}
