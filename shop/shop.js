import { canRequest, deliveryAreaStatus, loadCatalogue, matches, money, node, orderRequest } from './model.js?v=2';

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
const deliveryChoice = byId('fulfillment-delivery');
const pickupChoice = byId('fulfillment-pickup');
const area = byId('delivery-area');
const storageKey = 'dek450-pickup-basket-v1';

function loadBasket() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    return new Map(Array.isArray(saved) ? saved : []);
  } catch {
    return new Map();
  }
}

function init({ items, entries, delivery }) {
  let order = { lines: [], subtotal: 0 };
  const format = pesewas => money.format(pesewas / 100);

  function renderOrder() {
    const where = branch.value;
    const settings = delivery[where];
    if (!settings.enabled && deliveryChoice.checked) pickupChoice.checked = true;
    const shipping = deliveryChoice.checked;
    byId('delivery-info').hidden = !shipping;
    byId('order-note').textContent = shipping
      ? 'The branch confirms stock, delivery charges and timing on WhatsApp. Share the exact address there after confirmation.'
      : 'The branch confirms your request, stock and price before pickup.';
    const warning = shipping ? deliveryAreaStatus(settings, area.value) : '';
    const deliveryLabel = byId('delivery-status');
    deliveryLabel.textContent = warning || (shipping ? (settings.feePesewas === null
      ? 'Delivery fee and availability confirmed by the branch.'
      : 'Estimated delivery fee: ' + format(settings.feePesewas)) : '');
    if (shipping && area.value.trim() && warning) area.setAttribute('aria-invalid', 'true');
    else area.removeAttribute('aria-invalid');

    const totalLabel = byId('total');
    totalLabel.hidden = !order.lines.length;
    if (order.lines.length) {
      totalLabel.textContent = shipping && !warning && settings.feePesewas !== null
        ? 'Estimated total: ' + format(order.subtotal + settings.feePesewas)
        : 'Estimated subtotal: ' + format(order.subtotal);
    }
    const link = orderRequest({ method: shipping ? 'delivery' : 'pickup', branch: where, area: area.value,
      delivery: settings, ...order });
    submit.hidden = !link;
    if (link) submit.href = link;
    else submit.removeAttribute('href');
  }

  function updateDeliveryOptions() {
    const settings = delivery[branch.value];
    deliveryChoice.disabled = !settings.enabled;
    const label = deliveryChoice.parentElement.querySelector('span');
    label.textContent = settings.enabled ? 'Delivery' : 'Delivery unavailable from this branch';
    byId('delivery-zones').replaceChildren(...settings.areas.map(name => {
      const option = node('option');
      option.value = name;
      return option;
    }));
  }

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
      : (lines.length ? 'Selected branch: ' + branches[where] : 'Your basket is empty.');
    byId('basket-count').textContent = quantity;
    order = { lines, subtotal: total };
    renderOrder();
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
      const add = node('button', '＋ Add to basket', 'sf-action');
      add.setAttribute('aria-label', 'Add ' + item.name + ' to your basket');
      add.addEventListener('click', () => {
        const count = basket.get(item.id) || 0;
        if (count >= Math.min(available, 10)) {
          byId('bag-status').textContent = 'You have reached the order limit for ' + item.name + '.';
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
  branch.addEventListener('change', () => { updateDeliveryOptions(); renderBasket(); refresh(); });
  for (const method of [pickupChoice, deliveryChoice]) method.addEventListener('change', renderOrder);
  area.addEventListener('input', renderOrder);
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

  updateDeliveryOptions();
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
