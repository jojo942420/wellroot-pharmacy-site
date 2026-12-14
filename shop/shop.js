import { branches, canRequest, loadCatalogue, matches, node } from './model.js?v=4';
import { connectRetailTracking, retailRequest } from './retail.js?v=instant-1';
import { mergeLiveCatalogue, productLink, refreshLiveCatalogue, watchLiveCatalogue } from './live-catalogue.js?v=instant-1';
import { FREE_DELIVERY_THRESHOLD, quoteDelivery, whatsappOrder, zonesFor } from './checkout.js?v=1';

const byId = id => document.getElementById(id);
const search = byId('search');
const category = byId('category');
const healthGoal = byId('health-goal');
const goals = new Map([
  ['Skin, hair & body', 'Skin & body care'],
  ['Daily nutrition', 'Vitamins'],
  ['Digestive wellness', 'Probiotics'],
  ['Women’s & men’s wellness', 'Women’s & men’s wellness'],
  ['General wellness', 'Other supplements'],
  ['Oral hygiene', 'Oral care'],
]);
goals.forEach((_, goal) => healthGoal.add(new Option(goal)));
const drawerBranch = byId('checkout-branch');
const basketDialog = byId('basket');
const detailsDialog = byId('product-details');
const serviceDialog = byId('service-drawer');
const amounts = new Intl.NumberFormat('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const format = pesewas => '₵' + amounts.format(pesewas / 100);

function openDialog(dialog) {
  if (!dialog.open) dialog.showModal();
}

document.querySelectorAll('[data-open-basket]').forEach(button => {
  button.addEventListener('click', () => openDialog(basketDialog));
});
if (location.hash === '#basket') openDialog(basketDialog);

const services = {
  triage: ['Speak to a pharmacist', 'Call the branch for prescription enquiries, help finding a product or personal advice. Bring your prescription to the pharmacy if asked.',
    [['Call 050 211 3175', 'tel:+233502113175'], ['Call 024 844 2602', 'tel:+233248442602']]],
  interactions: ['Medicine and supplement review', 'Ask a pharmacist to review your medicines and supplements together. Have the product names, strengths and labels available when you call.',
    [['Call 050 211 3175', 'tel:+233502113175'], ['Call 024 844 2602', 'tel:+233248442602']]],
  quote: ['Medical supplies quotes', 'Request bulk pricing, equipment availability or sourcing help from PK Green Supply Venture.',
    [['Open the medical supplies quote form', 'https://pkgreene.com/request-a-quote.html']]],
};
document.querySelectorAll('[data-service]').forEach(button => button.addEventListener('click', () => {
  const [title, description, links] = services[button.dataset.service];
  byId('service-title').textContent = title;
  const body = byId('service-content');
  body.replaceChildren(node('p', description));
  links.forEach(([text, href]) => {
    const link = node('a', text, 'sf-detail-link');
    link.href = href;
    body.append(link);
  });
  openDialog(serviceDialog);
}));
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
const cartStep = byId('cart-step');
const checkoutStep = byId('checkout-step');
const checkoutStart = byId('start-checkout');
const retailForm = byId('retail-checkout');
const paymentChoice = byId('payment-choice');
const placeOrder = byId('place-order');
const showTracking = connectRetailTracking();

function showCartStep(isCheckout, focus = true) {
  cartStep.hidden = isCheckout;
  checkoutStep.hidden = !isCheckout;
  if (focus) (isCheckout ? byId('checkout-heading') : checkoutStart).focus();
}

checkoutStart.addEventListener('click', () => showCartStep(true));
byId('back-to-cart').addEventListener('click', () => showCartStep(false));
basketDialog.addEventListener('close', () => showCartStep(false, false));
const deliveryChoice = byId('fulfillment-delivery');
const pickupChoice = byId('fulfillment-pickup');
const area = byId('delivery-area');
const storageKey = 'dek450_cart_v2';
const legacyStorageKey = 'dek450-pickup-basket-v1';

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
  for (const retrieve of [
    () => localStorage.getItem(storageKey),
    () => sessionStorage.getItem(legacyStorageKey),
  ]) {
    try {
      const saved = JSON.parse(retrieve());
      if (Array.isArray(saved)) return new Map(saved);
    } catch {
      // Browser storage can be disabled or contain data from an older version.
    }
  }
  return new Map();
}

function init(baseCatalogue, retail) {
  let { items, entries, delivery, availabilityUnavailable } = mergeLiveCatalogue(baseCatalogue, retail);
  const branchMap = new Map((retail?.branches ?? []).map(item => [item.id, item]));
  const availableToOrder = (item, entry, where) => {
    const setting = branchMap.get(where);
    if (setting && (!setting.open || (!setting.pickup && !setting.zones.length))) return false;
    if (entry?.live) return entry.pickup && entry.prices[where] !== null && entry.stock[where] > 0;
    return canRequest(item, entry, where);
  };
  const liveCheckout = () => order.items?.some(({ id }) => entries.get(id)?.live);
  const choiceEmail = byId('payment-email');
  const addressBlock = byId('delivery-address');

  function syncPaymentChoices() {
    const selected = paymentChoice.value;
    const methods = retail?.methods;
    paymentChoice.replaceChildren(new Option('Pay at pickup or delivery', 'at-fulfillment'));
    if (methods?.mobileMoney) paymentChoice.add(new Option('Mobile money service', 'mobile-money'));
    if (methods?.directTransfer) paymentChoice.add(new Option('Direct mobile money transfer', 'direct-transfer'));
    if ([...paymentChoice.options].some(option => option.value === selected)) paymentChoice.value = selected;
    choiceEmail.hidden = paymentChoice.value !== 'mobile-money';
    retailForm.elements.email.required = !choiceEmail.hidden;
  }
  syncPaymentChoices();
  paymentChoice.addEventListener('change', () => {
    choiceEmail.hidden = paymentChoice.value !== 'mobile-money';
    retailForm.elements.email.required = !choiceEmail.hidden;
  });
  let order = { lines: [], subtotal: 0 };
  let previousQuantity = null;
  let refreshDetailControls;
  let detailId;
  let zones = [];
  const publishedPrice = item => {
    const entry = entries.get(item.id);
    return entry?.live ? entry.prices[branch.value] : entry?.pricePesewas ?? null;
  };
  let pending;
  let busy = false;
  retailForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !liveCheckout() || placeOrder.disabled) return;
    const previousQuote = orderQuote();
    const fields = Object.fromEntries(new FormData(retailForm));
    const shipping = deliveryChoice.checked;
    const total = order.subtotal + (shipping ? quoteDelivery(zones, area.value, order.subtotal).fee : 0);
    const payload = { ...fields, branch: branch.value, delivery: shipping, zone: area.value, lines: order.items, total };
    const signature = JSON.stringify(payload);
    if (pending?.signature !== signature) pending = {
      signature, id: crypto.randomUUID(),
      token: Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join(''),
    };
    const notice = byId('order-feedback');
    busy = placeOrder.disabled = true;
    notice.textContent = 'Checking current prices and stock…';
    try {
      await refreshLiveCatalogue();
      if (previousQuote !== orderQuote()) {
        notice.textContent = 'Your basket or delivery fee changed. Review the updated total before placing the order.';
        return;
      }
      notice.textContent = 'Sending your order…';
      const result = await retailRequest('order', { ...payload, id: pending.id, token: pending.token });
      const key = pending.id + '.' + pending.token;
      basket.clear();
      pending = undefined;
      retailForm.reset();
      notice.textContent = '';
      renderBasket();
      syncQuantityControls();
      basketDialog.close();
      showTracking(key, result);
    } catch (failure) {
      if (failure.status === 409) await refreshLiveCatalogue().catch(() => {});
      notice.textContent = failure.status ? failure.message : 'The order could not be confirmed. Retry with the same order details.';
    } finally {
      busy = false;
      renderOrder();
    }
  });
  function orderQuote() {
    return JSON.stringify([branch.value, deliveryChoice.checked, area.value, order.items, order.lines,
      deliveryChoice.checked ? quoteDelivery(zones, area.value, order.subtotal).fee : 0, paymentChoice.value]);
  }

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
    price.append(node('span', '₵', 'sf-currency'), node('span', amounts.format(pesewas / 100)));
    return price;
  }

  function stockStatus(entry, where) {
    const quantity = entry.stock[where];
    if (quantity == null) return ['Check stock', 'unknown'];
    if (quantity === 0) return ['Out of stock', 'out'];
    if (quantity <= 5) return ['Low stock · ' + quantity + ' left', 'low'];
    return ['In stock', 'in'];
  }

  function enquiryLink(item) {
    const call = node('a', 'Enquire', 'sf-enquire-link');
    call.href = 'tel:+233502113175';
    call.setAttribute('aria-label', 'Call to enquire about ' + item.name);
    return call;
  }

  function renderOrder() {
    const where = branch.value;
    if (deliveryChoice.disabled && deliveryChoice.checked) pickupChoice.checked = true;
    if (pickupChoice.disabled && !deliveryChoice.disabled) deliveryChoice.checked = true;
    const shipping = deliveryChoice.checked;
    byId('delivery-info').hidden = !shipping;
    byId('order-note').textContent = shipping
      ? 'The branch confirms stock, rider timing and payment before dispatch.'
      : 'Pickup target: 30 minutes after the branch confirms your request. Ask about payment at pickup.';
    const quote = quoteDelivery(zones, area.value, order.subtotal);
    const deliveryFee = shipping ? quote.fee : 0;
    byId('delivery-status').textContent = !shipping || !area.value ? '' : deliveryFee === null
      ? 'The branch will confirm the delivery fee.' : deliveryFee === 0 ? 'Free delivery' : 'Delivery fee: ' + format(deliveryFee);
    byId('delivery-progress').value = Math.min(order.subtotal, FREE_DELIVERY_THRESHOLD);
    const remaining = FREE_DELIVERY_THRESHOLD - order.subtotal;
    byId('delivery-progress-label').textContent = remaining > 0
      ? format(remaining) + ' more for free delivery' : 'Free delivery unlocked';

    byId('order-summary').hidden = !order.lines.length;
    byId('subtotal').textContent = format(order.subtotal);
    byId('delivery-fee-row').hidden = !shipping;
    byId('delivery-fee').textContent = deliveryFee === null ? (quote.valid ? 'Branch quote' : 'Select a zone') : format(deliveryFee);
    const amount = byId('total');
    const amountText = deliveryFee === null ? format(order.subtotal) + ' + delivery' : format(order.subtotal + deliveryFee);
    if (amount.textContent !== amountText && order.lines.length) {
      animateFeedback(amount, [{ opacity: .68, translate: '0 3px' }, { opacity: 1, translate: '0 0' }], 220);
    }
    amount.textContent = amountText;
    checkoutUrl = (!shipping || quote.valid) && whatsappOrder({
      branch: branches[where], method: shipping ? 'delivery' : 'pickup',
      zone: area.value, deliveryFee, ...order,
    });
    const online = Boolean(liveCheckout());
    retailForm.hidden = !online;
    submit.hidden = online;
    const mixed = online && order.items.some(({ id }) => !entries.get(id)?.live);
    placeOrder.disabled = busy || mixed || !checkoutUrl || deliveryFee === null || (pickupChoice.disabled && deliveryChoice.disabled);
    submit.disabled = !checkoutUrl || (pickupChoice.disabled && deliveryChoice.disabled);
    addressBlock.hidden = !shipping;
    retailForm.elements.address.required = shipping && online;
    if (online) byId('order-note').textContent = mixed
      ? 'Place online orders and WhatsApp requests as separate baskets.'
      : 'The branch confirms stock before you pay. Save your tracking link after placing the order.';
  }

  function updateDeliveryOptions() {
    const settings = delivery[branch.value];
    const previousZone = area.value;
    const managed = branchMap.get(branch.value);
    zones = managed ? managed.zones : zonesFor(branch.value, settings);
    pickupChoice.disabled = managed ? !managed.open || !managed.pickup : false;
    area.replaceChildren(new Option('Select a zone', ''), ...zones.map(([name, fee]) =>
      new Option(fee === null ? name : name + ' · ' + format(fee), name)));
    if (zones.some(([name]) => name === previousZone)) area.value = previousZone;
    drawerBranch.value = branch.value;
    const summary = byId('branch-delivery-info');
    const info = managed && !managed.pickup && !zones.length ? 'Online checkout is paused at this branch.'
      : zones.length ? (managed?.pickup === false ? 'Rider delivery' : 'Pickup or rider delivery') + ' · Free delivery on eligible baskets from ₵400.'
      : 'Branch pickup available for eligible items.';
    summary.textContent = managed && !managed.open ? 'Online ordering is paused at this branch. ' + managed.hours
      : availabilityUnavailable && !managed
      ? 'Stock and prices are temporarily unavailable. Call the branch to confirm.'
      : [info, managed?.hours, settings.serviceNote].filter(Boolean).join(' ');
    summary.hidden = false;
    const publicHours = byId('live-branch-hours');
    if (publicHours && branchMap.size)
      publicHours.textContent = [...branchMap.values()].map(item => (item.id === 'klagon' ? 'Klagon' : 'Tamale') + ' · ' + item.hours).join(' | ');
    deliveryChoice.disabled = !zones.length || (availabilityUnavailable && !managed);
    byId('delivery-choice-label').textContent = zones.length ? 'Rider delivery' : 'Rider delivery unavailable';
  }

  const basket = loadBasket();
  let byProduct = new Map(items.map(item => [item.id, item]));
  function syncCategories(preferred = category.value) {
    category.replaceChildren(new Option('All categories', ''), ...[...new Set(items.map(item => item.category))].sort()
      .map(group => new Option(group, group)));
    if ([...category.options].some(option => option.value === preferred)) category.value = preferred;
  }
  const query = new URLSearchParams(location.search);
  const productId = query.get('product');
  if (Object.hasOwn(branches, query.get('branch'))) branch.value = query.get('branch');
  else {
    try {
      const saved = localStorage.getItem(storageKey + '_branch');
      if (Object.hasOwn(branches, saved)) branch.value = saved;
    } catch {}
  }
  orderReady.checked = query.get('ready') === '1';
  let visibleCount = pageSize;
  if (byProduct.has(productId)) search.value = byProduct.get(productId).name;
  syncCategories(query.get('category'));

  function renderBasket(focusItem, focusStep) {
    const where = branch.value;
    let total = 0;
    let quantity = 0;
    let removed = false;
    bag.replaceChildren();
    const lines = [];
    const orderItems = [];
    let focusButton;
    let changedCount;
    for (const [id, count] of basket) {
      const item = byProduct.get(id);
      const entry = entries.get(id);
      if (!item || !availableToOrder(item, entry, where) || !Number.isInteger(count) || count < 1) {
        basket.delete(id);
        removed = true;
        continue;
      }
      const accepted = Math.min(count, entry.stock[where], 10);
      if (accepted < count) removed = true;
      basket.set(id, accepted);
      const price = publishedPrice(item);
      total += accepted * price;
      orderItems.push({ id, quantity: accepted, unitPrice: price });
      quantity += accepted;
      lines.push(accepted + ' × ' + item.name + ' at ' + format(price));
      const li = node('li', '', 'sf-bag-item');
      const info = node('div', '', 'sf-bag-info');
      info.append(node('strong', item.name), node('span', format(price) + ' each', 'sf-note'));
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
          syncQuantityControls();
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
      amounts.append(quantityControls, node('strong', format(accepted * price), 'sf-line-total'));
      if (item.image) {
        const thumbnail = node('img', '', 'sf-bag-thumb');
        thumbnail.src = new URL(item.image, siteRoot);
        thumbnail.alt = '';
        li.append(thumbnail);
      }
      li.append(info, amounts);
      bag.append(li);
    }
    if (!availabilityUnavailable || retail) {
      try {
        localStorage.setItem(storageKey, JSON.stringify([...basket]));
        localStorage.setItem(storageKey + '_branch', where);
      } catch {}
    }
    byId('bag-status').textContent = removed ? 'Basket adjusted for availability at this branch.'
      : (lines.length ? 'Selected branch: ' + branches[where] : 'Your basket is empty.');
    const counts = document.querySelectorAll('[data-cart-count]');
    for (const count of counts) count.textContent = quantity;
    checkoutStart.disabled = !quantity;
    byId('cart-subtotal').hidden = !quantity;
    byId('cart-subtotal-amount').textContent = format(total);
    if (!quantity && !checkoutStep.hidden) showCartStep(false, false);
    if (previousQuantity !== null && previousQuantity !== quantity) {
      for (const count of counts) animateFeedback(count, [{ scale: 1 }, { scale: 1.18, offset: .4 }, { scale: 1 }]);
      animateFeedback(changedCount, [{ scale: .88 }, { scale: 1 }], 180);
    }
    previousQuantity = quantity;
    order = { lines, items: orderItems, subtotal: total };
    renderOrder();
    if (focusItem) (focusButton || byId('basket-title')).focus();
  }

  function showProduct(item) {
    const productUrl = productLink(item);
    detailId = item.id;
    const detail = byId('detail-content');
    byId('detail-title').textContent = item.name;
    const identifiers = node('p', [item.brand, item.category, 'Catalogue SKU: ' + item.id].filter(Boolean).join(' · '), 'sf-note');
    const summary = node('div', '', 'sf-detail-summary');
    if (item.image) {
      const image = node('img', '', 'sf-detail-product');
      image.src = new URL(item.image, siteRoot);
      image.alt = item.name;
      summary.append(image);
    }
    const purchase = node('div', '', 'sf-detail-purchase');
    const controls = node('div', '', 'sf-card-quantity');
    const [status] = stockStatus(entries.get(item.id), branch.value);
    purchase.append(identifiers, priceDisplay(publishedPrice(item)),
      node('p', status + ' · ' + branches[branch.value], 'sf-note'), controls);
    if (!item.retailPickup) purchase.append(enquiryLink(item));
    summary.append(purchase);
    refreshDetailControls = makeQuantityControls(item, controls);
    refreshDetailControls();
    detail.replaceChildren(summary, node('p', item.searchText));
    if (item.pack) detail.append(node('p', item.pack));
    if (item.ingredients?.length) {
      const list = node('ul');
      list.append(...item.ingredients.map(value => node('li', value)));
      detail.append(node('h3', 'Listed ingredients'), list);
    }
    if (item.label) {
      const image = node('img', '', 'sf-detail-image');
      image.src = new URL(item.label, siteRoot);
      image.alt = 'Label for ' + item.name;
      const fullLabel = node('a', 'Open full-size label', 'sf-detail-link');
      fullLabel.href = image.src;
      detail.append(image, fullLabel);
    }
    const page = node('a', 'Open product page', 'sf-detail-link');
    page.href = productUrl;
    const advice = node('a', 'Call a pharmacist about dosage or interactions', 'sf-detail-link');
    advice.href = 'tel:+233502113175';
    if (item.hasPage !== false) detail.append(page);
    detail.append(advice);
    openDialog(detailsDialog);
  }

  detailsDialog.addEventListener('close', () => { refreshDetailControls = undefined; detailId = undefined; });

  function syncQuantityControls() {
    for (const card of grid.children) card.dispatchEvent(new Event('basketchange'));
    refreshDetailControls?.();
  }

  function makeQuantityControls(item, controls) {
    const entry = entries.get(item.id);
    return function renderControls(focusStep) {
      controls.replaceChildren();
      const count = basket.get(item.id) || 0;
      const limit = Math.min(entry.stock[branch.value], 10);
      const stepper = node('div', '', count ? 'sf-stepper' : '');
      stepper.setAttribute('role', 'group');
      stepper.setAttribute('aria-label', 'Quantity for ' + item.name);
      for (const step of count ? [-1, 1] : [1]) {
        const button = node('button', step < 0 ? '−' : '+', count ? '' : 'sf-add');
        if (!count) {
          const mark = node('span', '+', 'sf-add-mark');
          mark.setAttribute('aria-hidden', 'true');
          button.replaceChildren(mark);
        }
        button.type = 'button';
        button.dataset.step = step;
        button.setAttribute('aria-label', (!count ? 'Add to cart: ' : step < 0 ? 'Remove one ' : 'Add one ') + item.name);
        button.disabled = step > 0 && (!availableToOrder(item, entry, branch.value) || count >= limit);
        if (!count && button.disabled) button.title = !item.retailPickup
          ? 'Available by enquiry' : 'Unavailable for this branch';
        button.addEventListener('click', () => {
          const next = count + step;
          if (next) basket.set(item.id, next);
          else basket.delete(item.id);
          renderBasket();
          for (const card of grid.children) {
            if (!card.contains(controls)) card.dispatchEvent(new Event('basketchange'));
          }
          if (!detailsDialog.contains(controls)) refreshDetailControls?.();
          renderControls(step);
          byId('basket-feedback').textContent = next + ' ' + item.name + ' in your basket.';
        });
        stepper.append(button);
        if (step < 0) stepper.append(node('span', String(count), 'sf-stepper-count'));
      }
      controls.append(stepper);
      if (focusStep) (stepper.querySelector('[data-step="' + focusStep + '"]:enabled') ||
        stepper.querySelector('button:enabled'))?.focus();
    };
  }

  function card(item) {
    const entry = entries.get(item.id);
    const [status, tone] = stockStatus(entry, branch.value);
    const el = node('article', '', 'sf-product');
    el.dataset.product = item.id;
    const gallery = node('div', '', 'sf-card-media');
    const media = node('button', '', 'sf-product-photo');
    media.type = 'button';
    media.setAttribute('aria-label', 'View label and product details for ' + item.name);
    media.setAttribute('aria-haspopup', 'dialog');
    media.addEventListener('click', () => showProduct(item));
    if (item.image) {
      const img = node('img');
      img.src = new URL(item.image, siteRoot);
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      media.append(img);
    } else {
      media.append(icon('package'));
    }
    if (item.label) {
      const back = node('img', '', 'sf-photo-back');
      back.alt = '';
      back.loading = 'lazy';
      back.decoding = 'async';
      const loadLabel = () => { back.src = new URL(item.label, siteRoot); };
      media.addEventListener('pointerenter', loadLabel, { once: true });
      back.addEventListener('load', () => { media.dataset.labelReady = 'true'; }, { once: true });
      media.append(back);
    }
    const badge = node('span', status, 'sf-stock-badge');
    badge.dataset.stock = tone;
    gallery.append(media, badge);
    el.append(gallery);

    const body = node('div', '', 'sf-product-main');
    const title = node('h3');
    const page = node('a', item.name);
    page.href = productLink(item);
    title.append(page);
    body.append(node('p', item.brand || item.category, 'sf-product-group'), title);
    if (item.pack) body.append(node('p', item.pack, 'sf-pack'));
    const actions = node('div', '', 'sf-card-actions');
    const controls = node('div', '', 'sf-card-quantity');
    actions.append(priceDisplay(publishedPrice(item)), controls);
    const label = node('button', 'Label & details', 'sf-label-link');
    label.type = 'button';
    label.setAttribute('aria-haspopup', 'dialog');
    label.addEventListener('click', () => showProduct(item));

    const renderControls = makeQuantityControls(item, controls);
    el.addEventListener('basketchange', () => renderControls());
    renderControls();
    const links = node('div', '', 'sf-card-links');
    links.append(label);
    if (!item.retailPickup) links.append(enquiryLink(item));
    body.append(links);
    el.append(body, actions);
    return el;
  }

  function renderProducts({ append = false, entrance = false } = {}) {
    const available = item => entries.get(item.id).stock[branch.value] > 0;
    const found = items.filter(item => (!category.value || item.category === category.value)
      && (!healthGoal.value || item.category === goals.get(healthGoal.value))
      && (!onlyStock.checked || available(item))
      && (!orderReady.checked || availableToOrder(item, entries.get(item.id), branch.value))
      && matches(item, search.value));
    if (sort.value === 'name') found.sort((a, b) => a.name.localeCompare(b.name, 'en-GH'));
    if (sort.value === 'stock') found.sort((a, b) => Number(available(b)) - Number(available(a)));
    if (sort.value.startsWith('price')) {
      const direction = sort.value === 'price-desc' ? -1 : 1;
      found.sort((a, b) => {
        const left = publishedPrice(a);
        const right = publishedPrice(b);
        if (left === null || right === null) return Number(left === null) - Number(right === null);
        return (left - right) * direction;
      });
    }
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
    reset.hidden = !(search.value.trim() || category.value || healthGoal.value || onlyStock.checked || orderReady.checked || sort.value);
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
  [category, healthGoal, sort, onlyStock, orderReady].forEach(control => control.addEventListener('change', refresh));
  function switchBranch() { updateDeliveryOptions(); renderBasket(); refresh(); }
  branch.addEventListener('change', switchBranch);
  drawerBranch.addEventListener('change', () => { branch.value = drawerBranch.value; switchBranch(); });
  for (const method of [pickupChoice, deliveryChoice]) method.addEventListener('change', renderOrder);
  area.addEventListener('change', renderOrder);
  reset.addEventListener('click', () => {
    search.value = '';
    category.value = '';
    healthGoal.value = '';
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
    healthGoal.value = '';
    onlyStock.checked = false;
    refresh();
    byId('browse-title').focus();
  }));

  updateDeliveryOptions();
  renderBasket();
  renderProducts({ entrance: true });

  watchLiveCatalogue(next => {
    if (next === retail) return;
    const previousQuote = orderQuote();
    const focusedCard = document.activeElement?.closest('[data-product]');
    const focusLabel = document.activeElement?.getAttribute('aria-label');
    retail = next;
    ({ items, entries, delivery, availabilityUnavailable } = mergeLiveCatalogue(baseCatalogue, retail));
    branchMap.clear();
    for (const item of retail.branches) branchMap.set(item.id, item);
    byProduct = new Map(items.map(item => [item.id, item]));
    const previousProductName = productId && baseCatalogue.items.find(item => item.id === productId)?.name;
    if (productId && (!search.value || search.value === previousProductName) && byProduct.has(productId))
      search.value = byProduct.get(productId).name;
    syncCategories();
    syncPaymentChoices();
    updateDeliveryOptions();
    renderBasket();
    renderProducts();
    if (focusedCard) {
      const newCard = [...grid.children].find(card => card.dataset.product === focusedCard.dataset.product);
      const replacement = [...(newCard?.querySelectorAll('button, a') ?? [])].find(control => focusLabel && control.getAttribute('aria-label') === focusLabel);
      (replacement ?? newCard?.querySelector('h3 a') ?? byId('browse-title')).focus({ preventScroll: true });
    }
    if (detailsDialog.open && detailId) {
      const item = byProduct.get(detailId);
      if (item) showProduct(item);
      else detailsDialog.close();
    }
    if (basketDialog.open && previousQuote !== orderQuote()) {
      const message = 'Your basket reflects the latest prices and availability.';
      byId('bag-status').textContent = message;
      if (!busy) byId('order-feedback').textContent = message;
    }
  });
  basketDialog.addEventListener('toggle', event => {
    if (event.newState === 'open') void refreshLiveCatalogue().catch(() => {});
  });
}

Promise.all([
  loadCatalogue({ allowUnavailableStock: true }).catch(() => null),
  refreshLiveCatalogue().catch(() => null),
]).then(([catalogue, retail]) => {
  if (!catalogue && !retail) throw new Error('Store unavailable');
  const empty = { items: [], entries: new Map(),
    delivery: Object.fromEntries(Object.keys(branches).map(branch => [branch, { enabled: false, areas: [] }])),
    availabilityUnavailable: true };
  init(catalogue ?? empty, retail);
}).catch(() => {
  const link = node('a', 'Open the product directory');
  link.href = new URL('products/index.html', siteRoot);
  byId('result').replaceChildren(document.createTextNode('The shop could not load. '), link);
});
