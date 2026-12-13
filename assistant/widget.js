import { connectAssistant } from './client.js?v=learning-1';
import { safeLink } from './engine.js';

const host = document.querySelector('main[data-product-id]');
if (host) {
  const assistant = connectAssistant();
  const element = (tag, content, className) => {
    const node = document.createElement(tag);
    if (content) node.textContent = content;
    if (className) node.className = className;
    return node;
  };
  const widget = element('details', '', 'dek-assistant-widget');
  widget.id = 'assistant';
  widget.append(element('summary', 'Ask Dek450 about this product'));
  const messages = element('div', '', 'dek-assistant-messages');
  messages.setAttribute('role', 'log');
  messages.setAttribute('aria-live', 'polite');
  messages.setAttribute('aria-label', 'Product assistant conversation');
  messages.append(element('p', 'Ask about the pack, listed ingredients, branch availability or delivery.'));
  const form = element('form');
  const label = element('label', 'Your product question');
  const input = element('input');
  input.name = 'question';
  input.required = true;
  input.maxLength = 500;
  input.autocomplete = 'off';
  label.append(input);
  const submit = element('button', 'Send');
  submit.type = 'submit';
  submit.dataset.button = 'primary';
  const reset = element('button', 'Clear chat');
  reset.type = 'button';
  reset.dataset.button = 'tertiary';
  const status = element('p', '');
  status.setAttribute('role', 'status');
  form.append(label, submit, reset);
  widget.append(messages, form, status, element('p', 'For personal medical advice, speak with a pharmacist. Keep personal and prescription details out of the chat.', 'dek-assistant-note'));
  host.append(widget);
  let activeRequest;
  function setBusy(busy) {
    submit.disabled = busy;
    submit.setAttribute('aria-busy', String(busy));
    submit.textContent = busy ? 'Sending…' : 'Send';
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (activeRequest || !input.value.trim()) return;
    const question = input.value.trim();
    input.value = '';
    const request = new AbortController();
    activeRequest = request;
    setBusy(true);
    messages.append(element('p', question, 'dek-assistant-question'));
    status.textContent = 'Preparing your reply…';
    try {
      const answer = await assistant.answer(question, request.signal);
      if (request.signal.aborted || !answer) return;
      const reply = element('div', '', 'dek-assistant-reply');
      for (const text of answer.replies) reply.append(element('p', text));
      for (const action of answer.actions) {
        const href = /^tel:\+?[0-9 ]+$/.test(action.href) ? action.href : safeLink(action.href);
        if (!href) continue;
        const link = element('a', action.label);
        link.href = href;
        link.dataset.button = 'secondary';
        reply.append(link);
      }
      if (answer.allowFeedback) {
        const feedback = element('button', 'Suggest this topic for review');
        feedback.type = 'button';
        feedback.dataset.button = 'tertiary';
        feedback.title = 'Sends only a topic and catalogue references, without your message.';
        feedback.addEventListener('click', async () => {
          feedback.disabled = true;
          try { feedback.textContent = await assistant.suggest(answer); }
          catch { feedback.textContent = 'Could not save. Click to retry.'; feedback.disabled = false; }
        });
        reply.append(feedback);
      }
      messages.append(reply);
      status.textContent = 'Reply ready.';
    } catch {
      if (!request.signal.aborted) status.textContent = 'The assistant is unavailable. Call 050 211 3175 or try again.';
    } finally {
      if (activeRequest === request) {
        activeRequest = null;
        setBusy(false);
      }
    }
  });
  reset.addEventListener('click', () => {
    activeRequest?.abort();
    activeRequest = null;
    assistant.reset();
    setBusy(false);
    messages.replaceChildren(element('p', 'Ask about this product or a branch.'));
    status.textContent = '';
    input.value = '';
    input.focus();
  });
}
