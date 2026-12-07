import { branches, canRequest, loadCatalogue, matches, money, node } from './model.js';

const byId = id => document.getElementById(id);
const search = byId('search');
const category = byId('category');
const branch = byId('branch');
const sort = byId('sort');
const onlyStock = byId('in-stock');
const more = byId('store-more');
const reset = byId('store-reset');
const categoryLinks = [...document.querySelectorAll('[data-store-category]')];
const siteRoot = new URL('../', import.meta.url);
const pageSize = 8;
const grid = byId('store-products');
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
  const query = new URLSearchParams(location.search);
  const productId = query.get('product');
  let visibleCount = pageSize;
  if (byProduct.has(productId)) search.value = byProduct.get(productId).name;
  for (const group of [...new Set(items.map(item => item.category))].sort()) {
    category.add(new Option(group, group));
  }
  const requestedCategory = query.get('category');
  if ([...category.options].some(option => option.value === requestedCategory)) category.value = requestedCategory;

  function renderBasket() {
    const where = branch.value;
    let total = 0;
    let quantity = 0;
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
      quantity += accepted;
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
    byId('basket-count').textContent = quantity;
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
    const productUrl = new URL('products/' + encodeURIComponent(item.id) + '.html', siteRoot);
    const el = node('article', '', 'sf-product');
    const photoLink = node('a', '', 'sf-product-photo');
    photoLink.href = productUrl;
    photoLink.setAttribute('aria-label', 'View ' + item.name);
    if (item.image) {
      const img = node('img');
      img.src = new URL(item.image, siteRoot);
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      photoLink.append(img);
    }
    el.append(photoLink);
    const body = node('div', '', 'sf-product-main');
    const title = node('h3');
    const details = node('a', item.name);
    details.href = productUrl;
    title.append(details);
    body.append(node('p', item.category, 'sf-product-group'), title);
    const label = available === null ? 'Check branch stock' : available ? 'In stock at this branch' : 'Out of stock at this branch';
    const stock = node('p', label, 'sf-stock');
    if (available > 0) stock.dataset.confirmed = 'true';
    body.append(stock);
    if (item.retailPickup && entry.pricePesewas !== null) {
      body.append(node('p', money.format(entry.pricePesewas / 100), 'sf-price'));
    }
    const actions = node('div', '', 'sf-card-actions');
    if (canRequest(item, entry, branch.value)) {
      const add = node('button', '＋ Add for pickup', 'sf-action');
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
      const call = node('a', 'Call to enquire', 'sf-action sf-outline');
      call.href = 'tel:+233502113175';
      call.setAttribute('aria-label', 'Call to enquire about ' + item.name);
      actions.append(call);
    }
    body.append(actions);
    el.append(body);
    return el;
  }

  function renderProducts({ append = false } = {}) {
    const available = item => entries.get(item.id).stock[branch.value] > 0;
    const found = items.filter(item => (!category.value || item.category === category.value)
      && (!onlyStock.checked || available(item)) && matches(item, search.value));
    if (sort.value === 'name') found.sort((a, b) => a.name.localeCompare(b.name, 'en-GH'));
    if (sort.value === 'stock') found.sort((a, b) => Number(available(b)) - Number(available(a)));
    const first = append ? grid.children.length : 0;
    const cards = found.slice(first, visibleCount).map(card);
    if (append) grid.append(...cards);
    else grid.replaceChildren(...cards);
    const showing = Math.min(visibleCount, found.length);
    byId('result').textContent = showing === found.length
      ? found.length + (found.length === 1 ? ' product' : ' products')
      : 'Showing ' + showing + ' of ' + found.length + ' products';
    more.hidden = showing >= found.length;
    reset.hidden = !(search.value.trim() || category.value || onlyStock.checked || sort.value);
    byId('store-empty').hidden = found.length > 0;
    categoryLinks.forEach(link => {
      if (link.dataset.storeCategory === category.value) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
  }

  function refresh() {
    visibleCount = pageSize;
    renderProducts();
  }

  search.addEventListener('input', refresh);
  search.addEventListener('keydown', event => {
    if (event.key === 'Enter') byId('browse-title').focus();
  });
  [category, sort, onlyStock].forEach(control => control.addEventListener('change', refresh));
  branch.addEventListener('change', () => { renderBasket(); refresh(); });
  reset.addEventListener('click', () => {
    search.value = '';
    category.value = '';
    sort.value = '';
    onlyStock.checked = false;
    refresh();
    category.focus();
  });
  more.addEventListener('click', () => {
    const first = grid.children.length;
    visibleCount += pageSize;
    renderProducts({ append: true });
    grid.children[first]?.querySelector('h3 a').focus();
  });
  categoryLinks.forEach(link => link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    search.value = '';
    category.value = link.dataset.storeCategory;
    onlyStock.checked = false;
    refresh();
    byId('browse-title').focus();
  }));

  renderBasket();
  renderProducts();
}

const showcase = document.querySelector('#products.sf-showcase details');
if (showcase) {
  const revealShowcase = () => {
    if (location.hash === '#products') showcase.open = true;
  };
  document.querySelectorAll('a[href="#products"]').forEach(link => {
    link.addEventListener('click', () => { showcase.open = true; });
  });
  window.addEventListener('hashchange', revealShowcase);
  revealShowcase();
}

loadCatalogue().then(init).catch(() => {
  byId('result').textContent = 'We could not load the shop. Call 050 211 3175 to check current availability.';
});
