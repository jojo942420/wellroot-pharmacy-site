const origin = 'https://api-v2.appdeploy.ai/app/dek450-owner-dashboard-2p5vp7';
const orderStorage = 'dek450_retail_orders_v1';
const orderFormat = /^[a-f0-9-]{36}\.[a-f0-9]{64}$/;

export async function retailRequest(path, body, timeout = 15000) {
  const response = await fetch(origin + '/api/retail/' + path, {
    method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    redirect: 'error', signal: AbortSignal.timeout(timeout),
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  if (!response.ok) throw Object.assign(new Error(value.error || 'The request could not be confirmed.'), { status: response.status });
  return value;
}

function savedOrders() {
  try { return JSON.parse(localStorage.getItem(orderStorage)) ?? {}; } catch { return {}; }
}
function saveOrder(key) {
  try {
    const orders = savedOrders();
    const [id] = key.split('.');
    const recent = Object.entries(orders).filter(([known, item]) => known !== id && item.at > Date.now() - 30 * 86400000).slice(0, 9);
    localStorage.setItem(orderStorage, JSON.stringify(Object.fromEntries([[id, { key, at: Date.now() }], ...recent])));
  } catch {}
}
function byId(id) { return document.getElementById(id); }
function node(tag, text = '') {
  const value = document.createElement(tag);
  value.textContent = text;
  return value;
}
const phaseLabel = {
  received: 'Waiting for branch confirmation', confirmed: 'Confirmed', preparing: 'Preparing your order',
  ready: 'Ready for handover', dispatched: 'Out for delivery', completed: 'Completed', cancelled: 'Cancelled',
};
const branchName = { klagon: 'Klagon, Tema', tamale: 'Tamale' };
const money = amount => '₵' + (amount / 100).toFixed(2);
const paymentNames = { 'at-fulfillment': 'Pay at pickup or delivery', 'direct-transfer': 'Direct mobile money transfer', 'mobile-money': 'Mobile money' };

export function connectRetailTracking() {
  const dialog = byId('track-order');
  const body = byId('track-details');
  const message = byId('track-status');
  let activeKey = '';
  let busy = false;
  let updateTimer;
  let lastOrder;
  const updates = node('section');
  updates.hidden = true;
  const toggle = node('button', 'Enable live updates');
  toggle.type = 'button';
  toggle.className = 'sf-back-button';
  toggle.setAttribute('aria-pressed', 'false');
  const help = node('p', 'Updates appear here while tracking is open.');
  help.className = 'sf-note';
  const alert = node('p');
  alert.setAttribute('role', 'status');
  alert.className = 'sf-live-update';
  updates.append(toggle, help, alert);
  message.after(updates);
  function notify(order) {
    if (toggle.getAttribute('aria-pressed') !== 'true' || !dialog.open) return;
    if (order?.phase === 'ready' && !order.delivery)
      alert.textContent = 'Order ' + order.shortCode + ' is ready for pickup at ' + branchName[order.branch] + '.';
    else if (order?.phase === 'dispatched')
      alert.textContent = 'Order ' + order.shortCode + ' is out for delivery.';
    else alert.textContent = '';
  }
  function setUpdates(enabled) {
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.textContent = enabled ? 'Turn off live updates' : 'Enable live updates';
    alert.textContent = enabled ? 'Live order updates are on.' : '';
  }
  toggle.addEventListener('click', () => {
    const enabled = toggle.getAttribute('aria-pressed') !== 'true';
    setUpdates(enabled);
    if (enabled && lastOrder && ['ready', 'dispatched'].includes(lastOrder.phase)) notify(lastOrder);
    if (enabled) void refresh('status', undefined, true);
  });

  function action(label, handler) {
    const button = node('button', label);
    button.type = 'button';
    button.className = 'sf-back-button';
    button.addEventListener('click', handler);
    return button;
  }

  function render(order) {
    const copyUrl = new URL(location.pathname, location.origin);
    copyUrl.hash = 'order=' + activeKey;
    const items = node('ul');
    items.className = 'sf-checkout-items';
    for (const line of order.lines) {
      const item = node('li');
      item.append(node('span', line.quantity + ' × ' + line.name + ' · ' + money(line.price) + ' each'),
        node('strong', money(line.price * line.quantity)));
      items.append(item);
    }
    const totals = node('dl');
    totals.className = 'sf-summary';
    for (const [name, amount] of [['Subtotal', order.total - order.fee], ['Delivery', order.fee], ['Total', order.total]]) {
      const row = node('div');
      if (name === 'Total') row.className = 'sf-summary-total';
      row.append(node('dt', name), node('dd', money(amount)));
      totals.append(row);
    }
    const contact = [order.customer, order.contact].filter(Boolean).join(' · ');
    const delivery = [order.address, order.zone].filter(Boolean).join(' · ');
    const method = order.payment || paymentNames[order.paymentChoice] || 'At fulfillment';
    const paymentStatus = order.paid ? 'Payment verified' : order.phase === 'cancelled' ? 'Order cancelled'
      : order.paymentPending ? 'Transfer awaiting verification'
      : order.paymentChoice === 'at-fulfillment' ? 'Payment due at fulfillment' : 'Awaiting payment';

    const url = node('input');
    url.readOnly = true;
    url.value = copyUrl.href;
    const label = node('label', 'Private tracking link');
    label.append(url);
    const receiptTitle = node('h3', (order.phase === 'received' ? 'Order received · ' : 'Order ') + order.shortCode);
    body.replaceChildren(receiptTitle, node('p', branchName[order.branch] + ' · ' + (order.delivery ? 'Rider delivery' : 'Branch pickup')),
      node('p', phaseLabel[order.phase] ?? order.phase));
    if (contact) body.append(node('p', 'Contact · ' + contact));
    if (delivery) body.append(node('p', 'Delivery · ' + delivery));
    if (order.billingAddress || delivery) body.append(node('p', 'Billing · ' + (order.billingAddress || 'Same as delivery')));
    body.append(node('h4', 'Purchased items'), items, totals, node('p', method + ' · ' + paymentStatus));
    if (order.refunded) body.append(node('p', 'Refund recorded · ' + money(order.refunded)));
    if (order.phase === 'received') body.append(node('p', 'Save your tracking link. The branch will confirm stock and timing before fulfillment.'));
    if (order.phase === 'ready' && !order.delivery) body.append(node('p', 'Bring your order number when you collect your items.'));
    if (order.canPay) {
      body.append(action('Pay with mobile money', () => refresh('pay')), action('Check payment status', () => refresh('verify')));
    }
    if (order.wallet) {
      body.append(node('p', 'Send ' + money(order.total) + ' to ' + order.wallet.name + ' at ' + order.wallet.number + '. Keep your wallet transaction reference.'));
      const form = node('form');
      form.className = 'sf-order-fields';
      const reference = node('input');
      reference.required = true; reference.maxLength = 80;
      const refLabel = node('label', 'Wallet transaction reference');
      refLabel.append(reference);
      const send = node('button', 'Submit transaction reference');
      send.className = 'sf-action';
      form.append(refLabel, send);
      form.addEventListener('submit', event => {
        event.preventDefault();
        void refresh('transfer', reference.value);
      });
      body.append(form);
    }
    body.append(action('Refresh order status', () => refresh('status')), label,
      action('Copy private link', async () => {
        try { await navigator.clipboard.writeText(copyUrl.href); message.textContent = 'Tracking link copied.'; }
        catch { url.focus(); url.select(); message.textContent = 'Copy the selected tracking link.'; }
      }));
  }

  async function refresh(actionName, reference, quiet = false) {
    if (busy || !activeKey) return;
    busy = true;
    const key = activeKey;
    const [id, token] = key.split('.');
    const controls = quiet ? [] : [...body.querySelectorAll('button:not(:disabled)')];
    for (const control of controls) control.disabled = true;
    if (!quiet) message.textContent = actionName === 'pay' ? 'Opening secure payment…' : 'Checking order…';
    try {
      const order = await retailRequest('track', { id, token, action: actionName, reference });
      if (key !== activeKey) return;
      if (order.url) {
        const url = new URL(order.url);
        if (url.origin !== 'https://checkout.paystack.com') throw new Error('The payment link could not be verified.');
        location.assign(url.href);
      } else {
        if (JSON.stringify(order) !== JSON.stringify(lastOrder) || actionName === 'transfer') render(order);
        updates.hidden = false;
        if (order.phase !== lastOrder?.phase) notify(order);
        lastOrder = order;
        if (!quiet || order.paid) message.textContent = '';
        if (actionName === 'transfer') message.textContent = 'Reference sent. The branch will verify the transfer.';
        if (actionName === 'verify' && order.canPay && !order.paid)
          message.textContent = 'Payment has not been confirmed. If your wallet was debited, check the payment status before paying again.';
      }
    } catch (failure) {
      if (key === activeKey && actionName === 'verify' && !lastOrder) {
        body.replaceChildren(action('Retry verification', () => refresh('verify')), action('View order', () => refresh('status')));
      }
      if (key === activeKey) message.textContent = failure.status ? failure.message : 'The order service is temporarily unavailable.';
    } finally {
      busy = false;
      for (const control of controls) control.disabled = false;
      if (key !== activeKey && activeKey) void refresh('status');
    }
  }

  function show(key, order, initialAction = 'status') {
    if (!dialog.open) dialog.showModal();
    if (typeof key !== 'string' || !orderFormat.test(key)) {
      activeKey = '';
      updates.hidden = true;
      setUpdates(false);
      body.replaceChildren(node('p', 'Open your private tracking link to view an order.'));
      message.textContent = '';
      return;
    }
    if (activeKey !== key) setUpdates(false);
    activeKey = key;
    updates.hidden = !order;
    clearInterval(updateTimer);
    updateTimer = setInterval(() => {
      if (dialog.open && document.visibilityState === 'visible' && !body.querySelector('form:focus-within')) void refresh('status', undefined, true);
    }, 15000);
    saveOrder(key);
    message.textContent = '';
    body.replaceChildren();
    lastOrder = order;
    if (order) render(order);
    else void refresh(initialAction);
  }

  dialog.addEventListener('close', () => { clearInterval(updateTimer); setUpdates(false); });
  window.addEventListener('pagehide', () => { clearInterval(updateTimer); });
  byId('open-tracking').addEventListener('click', () => {
    const recent = Object.values(savedOrders()).sort((a, b) => b.at - a.at);
    show(activeKey || recent[0]?.key);
  });
  const fromLink = /^#order=(.*)$/.exec(location.hash)?.[1];
  const callback = new URLSearchParams(location.search).get('order');
  if (fromLink && orderFormat.test(fromLink)) {
    history.replaceState(null, '', location.pathname);
    show(fromLink);
  } else if (callback) {
    const key = savedOrders()[callback]?.key;
    history.replaceState(null, '', location.pathname);
    show(key, undefined, 'verify');
  }
  return show;
}
