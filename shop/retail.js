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

export function connectRetailTracking() {
  const dialog = byId('track-order');
  const body = byId('track-details');
  const message = byId('track-status');
  let activeKey = '';
  let busy = false;
  let updateTimer;
  let lastOrder;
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
    for (const line of order.lines) items.append(node('li', line.quantity + ' × ' + line.name + ' · ' + money(line.price) + ' each'));
    const url = node('input');
    url.readOnly = true;
    url.value = copyUrl.href;
    const label = node('label', 'Private tracking link');
    label.append(url);
    body.replaceChildren(node('h3', 'Order ' + order.shortCode), node('p', branchName[order.branch] + ' · ' + (order.delivery ? 'Rider delivery' : 'Pickup')),
      node('p', phaseLabel[order.phase] ?? order.phase), items,
      node('p', 'Delivery ' + money(order.fee) + ' · Total ' + money(order.total)),
      node('p', order.paid ? 'Payment verified' : order.paymentPending ? 'Transfer awaiting verification' : 'Payment pending'));
    if (order.refunded) body.append(node('p', 'Refund recorded · ' + money(order.refunded)));
    if (order.phase === 'received') body.append(node('p', 'Check back after the branch confirms stock and timing.'));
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
    if (!quiet) message.textContent = 'Checking order…';
    try {
      const order = await retailRequest('track', { id, token, action: actionName, reference });
      if (key !== activeKey) return;
      if (order.url) {
        const url = new URL(order.url);
        if (url.origin !== 'https://checkout.paystack.com') throw new Error('The payment link could not be verified.');
        location.assign(url.href);
      } else {
        if (JSON.stringify(order) !== JSON.stringify(lastOrder) || actionName === 'transfer') render(order);
        lastOrder = order;
        if (!quiet) message.textContent = actionName === 'transfer' ? 'Reference sent. The branch will verify the transfer.' : '';
      }
    } catch (failure) {
      if (key === activeKey) message.textContent = failure.status ? failure.message : 'The order service is temporarily unavailable.';
    } finally {
      busy = false;
      if (key !== activeKey && activeKey) void refresh('status');
    }
  }

  function show(key, order) {
    if (!dialog.open) dialog.showModal();
    if (typeof key !== 'string' || !orderFormat.test(key)) {
      activeKey = '';
      body.replaceChildren(node('p', 'Open your private tracking link to view an order.'));
      message.textContent = '';
      return;
    }
    activeKey = key;
    clearInterval(updateTimer);
    updateTimer = setInterval(() => {
      if (dialog.open && document.visibilityState === 'visible' && !body.querySelector('form:focus-within')) void refresh('status', undefined, true);
    }, 15000);
    saveOrder(key);
    message.textContent = '';
    body.replaceChildren();
    lastOrder = order;
    if (order) render(order);
    else void refresh('status');
  }

  dialog.addEventListener('close', () => { clearInterval(updateTimer); });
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
    show(key);
    if (key) {
      const check = action('Verify mobile money payment', () => refresh('verify'));
      message.after(check);
      dialog.addEventListener('close', () => check.remove(), { once: true });
    }
  }
  return show;
}
