import { connectAssistant } from './client.js?v=instant-1';
import { safeLink } from './engine.js?v=instant-1';
import { watchLiveCatalogue } from '../shop/live-catalogue.js?v=instant-1';

const product = document.querySelector('main[data-product-id]');
const host = document.querySelector('[data-dek-assistant]') ?? product;
const node = (tag, text, className) => {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (className) item.className = className;
  return item;
};

if (host) {
  const assistant = connectAssistant();
  const widget = node('details', '', 'dek-assistant-widget');
  widget.id = 'assistant';
  widget.append(node('summary', 'Ask Dek450'));
  const panel = node('div', '', 'dek-assistant-panel');
  const messages = node('div', '', 'dek-assistant-messages');
  messages.setAttribute('role', 'log');
  messages.setAttribute('aria-label', 'Conversation');
  messages.setAttribute('aria-live', 'polite');

  const form = node('form');
  const input = node('input');
  input.setAttribute('aria-label', 'Ask about products, prices or delivery');
  input.placeholder = 'Ask a question';
  input.name = 'question';
  input.required = true;
  input.maxLength = 500;
  input.autocomplete = 'off';
  const submit = node('button', 'Send');
  submit.type = 'submit';
  form.append(input, submit);
  const note = node('p', 'For personal medical advice, ', 'dek-assistant-note');
  const phone = node('a', 'call the pharmacy');
  phone.href = 'tel:+233502113175';
  note.append(phone, '. Keep personal details out of chat.');
  const reset = node('button', 'Clear chat', 'dek-assistant-clear');
  reset.type = 'button';
  reset.hidden = true;
  const status = node('p', '', 'dek-assistant-status');
  status.setAttribute('role', 'status');
  panel.append(messages, form, status, note, reset);
  widget.append(panel);
  host.append(widget);

  let activeRequest;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (activeRequest || !input.value.trim()) return;
    const question = input.value.trim();
    input.value = '';
    const request = new AbortController();
    activeRequest = request;
    submit.disabled = true;
    reset.hidden = false;
    messages.append(node('p', question, 'dek-assistant-question'));
    messages.scrollTop = messages.scrollHeight;
    status.textContent = 'Checking…';
    try {
      const answer = await assistant.answer(question, request.signal);
      if (request.signal.aborted || !answer) return;
      const reply = node('div', '', 'dek-assistant-reply');
      for (const text of answer.replies) reply.append(node('p', text));
      const links = node('div', '', 'dek-assistant-links');
      for (const action of answer.actions) {
        const href = /^tel:\+?[0-9 ]+$/.test(action.href) ? action.href : safeLink(action.href);
        if (!href) continue;
        const link = node('a', action.label);
        link.href = href;
        links.append(link);
      }
      if (links.children.length) reply.append(links);
      messages.append(reply);
      messages.scrollTop = messages.scrollHeight;
      status.textContent = '';
    } catch {
      if (!request.signal.aborted) status.textContent = 'Chat is unavailable. Call 050 211 3175 or try again.';
    } finally {
      if (activeRequest === request) {
        activeRequest = null;
        submit.disabled = false;
      }
    }
  });

  reset.addEventListener('click', () => {
    activeRequest?.abort();
    activeRequest = null;
    assistant.reset();
    submit.disabled = false;
    messages.replaceChildren();
    status.textContent = '';
    input.value = '';
    reset.hidden = true;
    input.focus();
  });
  function openFromLink() {
    if (location.hash === '#assistant') widget.open = true;
  }
  window.addEventListener('hashchange', openFromLink);
  openFromLink();

  if (product) {
    const article = product.querySelector('article');
    const title = article.querySelector('h1');
    const description = article.querySelector('p');
    const back = product.querySelector('.back');
    let figure = article.querySelector('figure');
    let photo = figure?.querySelector('img');
    const notice = node('p', 'This product is no longer listed. ', 'dek-branch-prices');
    const browse = node('a', 'Browse the shop');
    browse.href = new URL('../shop/', import.meta.url);
    notice.append(browse, '.');
    notice.hidden = true;
    article.before(notice);
    const prices = node('div', '', 'dek-branch-prices');
    const identity = node('p');
    identity.hidden = true;
    title.after(identity);
    const details = article.querySelector('.actions');
    details.before(prices);

    watchLiveCatalogue(live => {
      if (!Array.isArray(live.catalogue)) return;
      const item = live.catalogue.find(item => item.id === product.dataset.productId);
      const hidden = !item && live.hidden?.includes(product.dataset.productId);
      article.hidden = widget.hidden = back.hidden = Boolean(hidden);
      notice.hidden = !hidden;
      if (hidden) {
        document.title = 'Product unavailable | Dek450 Pharmacy';
        return;
      }
      if (!item) return;
      document.title = item.name + ' | Dek450 Pharmacy';
      title.textContent = item.name;
      identity.textContent = [item.brand, item.pack, item.category].filter(Boolean).join(' · ');
      identity.hidden = !identity.textContent;
      const categoryLink = back.querySelector('a');
      if (categoryLink) back.replaceChildren(categoryLink, ' / ' + item.category);
      description.textContent = item.description || '';
      description.hidden = !item.description;
      const meta = document.querySelector('meta[name="description"]');
      if (meta) meta.content = item.description || item.name + ' at Dek450 Pharmacy.';
      if (typeof item.image === 'string') {
        const image = item.image && safeLink(item.image);
        if (image) {
          if (!figure) {
            figure = node('figure');
            article.append(figure);
          }
          if (!photo) {
            photo = node('img');
            figure.append(photo);
          }
          if (image !== photo.src) photo.src = image;
          photo.alt = item.name;
        }
        if (figure) figure.hidden = !image;
      }
      const list = node('dl');
      for (const branch of live.branches) {
        const stock = branch.stock[item.id];
        const name = branch.id === 'klagon' ? 'Klagon' : 'Tamale';
        const branchTitle = node('dt', name);
        const amount = stock?.price == null ? '' : '₵' + (stock.price / 100).toFixed(2);
        const quantity = Number.isInteger(stock?.quantity) && stock.quantity >= 0 ? stock.quantity + ' in stock' : '';
        const summary = node('dd', [amount, quantity].filter(Boolean).join(' · '));
        if (item.online && branch.open && stock?.price != null && stock.quantity > 0 && (branch.pickup || branch.zones.length)) {
          const order = node('a', 'Shop ' + name);
          const url = new URL('../shop/', import.meta.url);
          url.search = new URLSearchParams({ product: item.id, branch: branch.id });
          order.href = url;
          summary.append(' · ', order);
        }
        list.append(branchTitle, summary);
      }
      prices.replaceChildren(list);
    });
  }
}
