import { branches, canRequest, deliveryAreaStatus, loadCatalogue, matches, money, node, orderRequest } from './model.js?v=3';

const byId = id => document.getElementById(id);
const search = byId('search');
const category = byId('category');
const branch = byId('branch');
const sort = byId('sort');
const onlyStock = byId('in-stock');
const orderReady = byId('order-ready');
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

const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const activeFeedback = new WeakMap();

function animateFeedback(element, keyframes, duration = 240) {
  if (reducedMotion?.matches || typeof element?.animate !== 'function') return;
  activeFeedback.get(element)?.cancel();
  activeFeedback.set(element, element.animate(keyframes, {
    duration,
    easing: 'cubic-bezier(.2, .7, .25, 1)',
  }));
}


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
  let previousQuantity = null;
  const format = pesewas => money.format(pesewas / 100);
  const publishedPrice = item => item.retailPickup ? entries.get(item.id).pricePesewas : null;
  let checkoutUrl = null;
  submit.addEventListener('click', () => {
    if (checkoutUrl) location.assign(checkoutUrl);
  });

  function icon(name) {
    const el = node('span', '', 'sf-icon sf-icon-' + name);
    el.setAttribute('aria-hidden', 'true');
    return el;
  }

  function priceDisplay(pesewas) {
    if (pesewas === null) return node('span', 'Price on enquiry', 'sf-price-pending');
    const price = node('span', '', 'sf-unit-price');
    for (const part of money.formatToParts(pesewas / 100)) {
      price.append(node('span', part.value, part.type === 'currency' ? 'sf-currency' : ''));
    }
    return price;
  }

  function renderOrder() {
    const where = branch.value;
    const settings = delivery[where];
    if (!settings.enabled && deliveryChoice.checked) pickupChoice.checked = true;
    const shipping = deliveryChoice.checked;
    byId('delivery-info').hidden = !shipping;
    byId('order-note').textContent = shipping
      ? 'Send your request on WhatsApp. The branch confirms coverage, stock and timing before asking for the exact delivery address.'
      : 'Send your request on WhatsApp. The branch confirms stock and tells you when your order is ready.';
    const warning = shipping ? deliveryAreaStatus(settings, area.value) : '';
    const deliveryLabel = byId('delivery-status');
    deliveryLabel.textContent = warning || (shipping ? (settings.feePesewas === null
      ? 'Delivery fee and availability confirmed by the branch.'
      : 'Estimated delivery fee: ' + format(settings.feePesewas)) : '');
    if (shipping && area.value.trim() && warning) area.setAttribute('aria-invalid', 'true');
    else area.removeAttribute('aria-invalid');

    const deliveryFee = shipping ? (warning ? null : settings.feePesewas) : 0;
    byId('order-summary').hidden = !order.lines.length;
    byId('subtotal').textContent = format(order.subtotal);
    byId('delivery-fee-row').hidden = !shipping;
    byId('delivery-fee').textContent = deliveryFee === null ? (warning ? 'Enter a covered area' : 'Quote on WhatsApp') : format(deliveryFee);
    const amount = byId('total');
    const amountText = deliveryFee === null ? 'Awaiting delivery fee' : format(order.subtotal + deliveryFee);
    if (amount.textContent !== amountText && order.lines.length) {
      animateFeedback(amount, [{ opacity: .68, translate: '0 3px' }, { opacity: 1, translate: '0 0' }], 220);
    }
    amount.textContent = amountText;
    checkoutUrl = orderRequest({ method: shipping ? 'delivery' : 'pickup', branch: where, area: area.value,
      delivery: settings, ...order });
    submit.disabled = !checkoutUrl;
  }

  function updateDeliveryOptions() {
    const settings = delivery[branch.value];
    const summary = byId('branch-delivery-info');
    const details = [];
    if (settings.enabled) {
      details.push(settings.areas.length ? 'Delivery areas: ' + settings.areas.join(', ') : 'Delivery coverage confirmed on WhatsApp.');
      if (settings.feePesewas !== null) details.push('Estimated delivery fee: ' + format(settings.feePesewas) + '.');
    } else {
      details.push('Branch pickup available for eligible items.');
    }
    if (settings.serviceNote) details.push(settings.serviceNote);
    summary.textContent = details.join(' ');
    summary.hidden = false;
    deliveryChoice.disabled = !settings.enabled;
    const label = byId('delivery-choice-label');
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
  if (Object.hasOwn(branches, query.get('branch'))) branch.value = query.get('branch');
  orderReady.checked = query.get('ready') === '1';
  let visibleCount = pageSize;
  if (byProduct.has(productId)) search.value = byProduct.get(productId).name;
  for (const group of [...new Set(items.map(item => item.category))].sort()) {
    category.add(new Option(group, group));
  }
  const requestedCategory = query.get('category');
  if ([...category.options].some(option => option.value === requestedCategory)) category.value = requestedCategory;

  function renderBasket(focusItem, focusStep) {
    const where = branch.value;
    let total = 0;
    let quantity = 0;
    let removed = false;
    bag.replaceChildren();
    const lines = [];
    let focusButton;
    let changedCount;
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
      const li = node('li', '', 'sf-bag-item');
      const info = node('div', '', 'sf-bag-info');
      info.append(node('strong', item.name), node('span', format(entry.pricePesewas) + ' each', 'sf-note'));
      const quantityControls = node('div', '', 'sf-stepper');
      quantityControls.setAttribute('role', 'group');
      quantityControls.setAttribute('aria-label', 'Quantity for ' + item.name);
      for (const step of [-1, 1]) {
        const button = node('button', step < 0 ? '−' : '+');
        button.type = 'button';
        button.setAttribute('aria-label', (step < 0 ? 'Remove one ' : 'Add one ') + item.name);
        button.disabled = step > 0 && accepted >= Math.min(entry.stock[where], 10);
        button.addEventListener('click', () => {
          const next = accepted + step;
          if (next) basket.set(id, next);
          else basket.delete(id);
          renderBasket(id, step);
        });
        if (id === focusItem && !button.disabled && (!focusButton || step === focusStep)) focusButton = button;
        quantityControls.append(button);
        if (step < 0) {
          const countLabel = node('span', String(accepted), 'sf-stepper-count');
          if (id === focusItem) changedCount = countLabel;
          quantityControls.append(countLabel);
        }
      }
      const amounts = node('div', '', 'sf-bag-amounts');
      amounts.append(quantityControls, node('strong', format(accepted * entry.pricePesewas), 'sf-line-total'));
      li.append(info, amounts);
      bag.append(li);
    }
    try { sessionStorage.setItem(storageKey, JSON.stringify([...basket])); } catch {}
    byId('bag-status').textContent = removed ? 'Basket adjusted for availability at this branch.'
      : (lines.length ? 'Selected branch: ' + branches[where] : 'Your basket is empty.');
    const basketCount = byId('basket-count');
    basketCount.textContent = quantity;
    if (previousQuantity !== null && previousQuantity !== quantity) {
      animateFeedback(basketCount, [{ scale: 1 }, { scale: 1.18, offset: .4 }, { scale: 1 }]);
      animateFeedback(changedCount, [{ scale: .88 }, { scale: 1 }], 180);
    }
    previousQuantity = quantity;
    order = { lines, subtotal: total };
    renderOrder();
    if (focusItem) (focusButton || byId('basket-title')).focus();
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
    const stock = node('p', '', 'sf-stock');
    stock.append(icon('package'), node('span', label));
    if (available > 0) stock.dataset.confirmed = 'true';
    body.append(stock);
    const actions = node('div', '', 'sf-card-actions');
    actions.append(priceDisplay(publishedPrice(item)));
    if (item.retailPickup) {
      const add = node('button', '+', 'sf-add');
      add.type = 'button';
      add.disabled = !canRequest(item, entry, branch.value);
      add.title = add.disabled ? 'Available once the branch confirms price and stock' : 'Add to cart';
      add.setAttribute('aria-label', 'Add ' + item.name + ' to cart');
      add.addEventListener('click', () => {
        const count = basket.get(item.id) || 0;
        if (count >= Math.min(available, 10)) {
          byId('bag-status').textContent = 'You have reached the order limit for ' + item.name + '.';
          return;
        }
        basket.set(item.id, count + 1);
        renderBasket();
        byId('bag-status').textContent = 'Added ' + item.name + ' to your cart.';
        animateFeedback(add, [{ scale: 1 }, { scale: .91, offset: .35 }, { scale: 1 }], 210);
      });
      actions.append(add);
    } else {
      const call = node('a', '', 'sf-enquire');
      call.href = 'tel:+233502113175';
      call.title = 'Call to enquire';
      call.setAttribute('aria-label', 'Call to enquire about ' + item.name);
      call.append(icon('phone'));
      actions.append(call);
    }
    body.append(actions);
    el.append(body);
    return el;
  }

  function renderProducts({ append = false, entrance = false } = {}) {
    const available = item => entries.get(item.id).stock[branch.value] > 0;
    const found = items.filter(item => (!category.value || item.category === category.value)
      && (!onlyStock.checked || available(item))
      && (!orderReady.checked || canRequest(item, entries.get(item.id), branch.value))
      && matches(item, search.value));
    if (sort.value === 'name') found.sort((a, b) => a.name.localeCompare(b.name, 'en-GH'));
    if (sort.value === 'stock') found.sort((a, b) => Number(available(b)) - Number(available(a)));
    if (sort.value === 'price') found.sort((a, b) =>
      (publishedPrice(a) ?? Number.MAX_SAFE_INTEGER) - (publishedPrice(b) ?? Number.MAX_SAFE_INTEGER));
    const first = append ? grid.children.length : 0;
    const cards = found.slice(first, visibleCount).map((item, index) => {
      const element = card(item);
      if (entrance || append) {
        element.classList.add('sf-arrive');
        element.style.setProperty('--sf-index', index);
      }
      return element;
    });
    if (append) grid.append(...cards);
    else grid.replaceChildren(...cards);
    const showing = Math.min(visibleCount, found.length);
    byId('result').textContent = showing === found.length
      ? found.length + (found.length === 1 ? ' product' : ' products')
      : 'Showing ' + showing + ' of ' + found.length + ' products';
    more.hidden = showing >= found.length;
    reset.hidden = !(search.value.trim() || category.value || onlyStock.checked || orderReady.checked || sort.value);
    byId('store-empty').hidden = found.length > 0;
    byId('store-empty').textContent = orderReady.checked
      ? 'No products are ready to order with these filters. Call the branch to check availability.'
      : 'No products match those filters.';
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
  [category, sort, onlyStock, orderReady].forEach(control => control.addEventListener('change', refresh));
  branch.addEventListener('change', () => { updateDeliveryOptions(); renderBasket(); refresh(); });
  for (const method of [pickupChoice, deliveryChoice]) method.addEventListener('change', renderOrder);
  area.addEventListener('input', renderOrder);
  reset.addEventListener('click', () => {
    search.value = '';
    category.value = '';
    sort.value = '';
    onlyStock.checked = false;
    orderReady.checked = false;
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
  renderProducts({ entrance: true });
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
