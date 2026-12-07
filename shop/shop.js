import { branches, canRequest, loadCatalogue, matches, money, node } from './model.js';

const byId = id => document.getElementById(id);
const search = byId('search');
const category = byId('category');
const branch = byId('branch');
const grid = byId('products');
const bag = byId('bag');
const submit = byId('submit-request');
const storageKey = 'dek450-pickup-basket-v1';

function loadBasket() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    return new Map(Array.isArray(saved) ? saved : []);
  } catch {
    return new Map();
  }
}

function init({ items, entries }) {
  const basket = loadBasket();
  const byProduct = new Map(items.map(item => [item.id, item]));
  const productId = new URLSearchParams(location.search).get('product');
  if (byProduct.has(productId)) search.value = byProduct.get(productId).name;
  for (const group of [...new Set(items.map(item => item.category))].sort()) {
    category.add(new Option(group, group));
  }

  function renderBasket() {
    const where = branch.value;
    let total = 0;
    let removed = false;
    bag.replaceChildren();
    const lines = [];
    for (const [id, count] of basket) {
      const item = byProduct.get(id);
      const entry = entries.get(id);
      if (!item || !canRequest(item, entry, where) || !Number.isInteger(count) || count < 1) {
        basket.delete(id);
        removed = true;
        continue;
      }
      const accepted = Math.min(count, entry.stock[where], 10);
      if (accepted < count) removed = true;
      basket.set(id, accepted);
      total += accepted * entry.pricePesewas;
      lines.push(accepted + ' × ' + item.name + ' at ' + money.format(entry.pricePesewas / 100));
      const li = node('li');
      li.append(node('span', accepted + ' × ' + item.name));
      const remove = node('button', 'Remove');
      remove.setAttribute('aria-label', 'Remove one ' + item.name);
      remove.addEventListener('click', () => {
        if (accepted === 1) basket.delete(id);
        else basket.set(id, accepted - 1);
        renderBasket();
      });
      li.append(remove);
      bag.append(li);
    }
    try { sessionStorage.setItem(storageKey, JSON.stringify([...basket])); } catch {}
    byId('bag-status').textContent = removed ? 'Basket adjusted for availability at this branch.'
      : (lines.length ? 'Pickup branch: ' + branches[where] : 'Your basket is empty.');
    const totalLabel = byId('total');
    totalLabel.hidden = !lines.length;
    submit.hidden = !lines.length;
    if (!lines.length) {
      submit.removeAttribute('href');
      return;
    }
    totalLabel.textContent = 'Estimated subtotal: ' + money.format(total / 100);
    const message = ['Hello Dek450 Pharmacy. Please confirm this pickup request for ' + branches[where] + ':',
      ...lines, 'Estimated subtotal: ' + money.format(total / 100)].join('\n');
    submit.href = 'https://wa.me/233533805134?text=' + encodeURIComponent(message);
  }

  function card(item) {
    const entry = entries.get(item.id);
    const available = entry.stock[branch.value];
    const productUrl = '../products/' + encodeURIComponent(item.id) + '.html';
    const el = node('article', '', 'card');
    if (item.image) {
      const img = node('img');
      img.src = '../' + item.image;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      el.append(img);
    }
    el.append(node('p', item.category, 'secondary'), node('h3', item.name));
    if (item.retailPickup && entry.pricePesewas !== null) el.append(node('p', money.format(entry.pricePesewas / 100), 'price'));
    else el.append(node('p', 'Price on enquiry', 'secondary'));
    const label = available === null ? 'Stock not confirmed' : available ? 'In stock at this branch' : 'Out of stock at this branch';
    el.append(node('p', label, 'secondary'));
    const actions = node('div', '', 'actions');
    const details = node('a', 'Product details');
    details.href = productUrl;
    actions.append(details);
    if (canRequest(item, entry, branch.value)) {
      const add = node('button', '＋ Add for pickup');
      add.setAttribute('aria-label', 'Add ' + item.name + ' for pickup');
      add.addEventListener('click', () => {
        const count = basket.get(item.id) || 0;
        if (count >= Math.min(available, 10)) {
          byId('bag-status').textContent = 'You have reached the pickup limit for ' + item.name + '.';
          return;
        }
        basket.set(item.id, count + 1);
        renderBasket();
      });
      actions.append(add);
    } else {
      const call = node('a', 'Call the pharmacy');
      call.href = 'tel:+233502113175';
      actions.append(call);
    }
    el.append(actions);
    return el;
  }

  function renderProducts() {
    const found = items.filter(item => (!category.value || item.category === category.value) && matches(item, search.value));
    byId('result').textContent = found.length ? found.length + (found.length === 1 ? ' product' : ' products') : 'No products match your search.';
    grid.replaceChildren(...found.map(card));
  }

  search.addEventListener('input', renderProducts);
  category.addEventListener('change', renderProducts);
  branch.addEventListener('change', () => { renderBasket(); renderProducts(); });
  renderBasket();
  renderProducts();
}

loadCatalogue().then(init).catch(() => {
  byId('result').textContent = 'We could not load the shop. Call 050 211 3175 to check current availability.';
});
