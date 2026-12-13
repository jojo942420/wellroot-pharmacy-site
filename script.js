import { connectAssistant } from './assistant/client.js?v=learning-1';
import { safeLink } from './assistant/engine.js';

document.querySelector('#year').textContent = new Date().getFullYear();
const assistant = connectAssistant();
const chatForm = document.querySelector('#chatForm');
const chatInput = document.querySelector('#chatInput');
const chatMessages = document.querySelector('#chatMessages');
const chatPrompts = document.querySelector('.chat-prompts');
const chatReset = document.querySelector('#chatReset');
const chatStatus = document.querySelector('#chatStatus');
const pharmacistPortrait = document.querySelector('#pharmacistPortrait');
const welcomeMessage = chatMessages.firstElementChild.cloneNode(true);

function addChatMessage(lines, kind, actions = []) {
  const row = document.createElement('div');
  row.className = 'message-row ' + (kind === 'user' ? 'user-row' : 'assistant-row');

  const content = document.createElement('div');
  content.className = 'message-content';
  const author = document.createElement('span');
  author.className = 'message-author';
  author.textContent = kind === 'user' ? 'You' : 'Dek450 Assistant';

  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble ' + (kind === 'user' ? 'user-bubble' : 'assistant-bubble');
  for (const line of lines) {
    const paragraph = document.createElement('p');
    paragraph.textContent = line;
    bubble.append(paragraph);
  }
  if (actions.length) {
    const links = document.createElement('div');
    links.className = 'chat-actions';
    for (const action of actions) {
      const anchor = document.createElement('a');
      const href = typeof action.href === 'string' && (/^tel:\+?[0-9 ]+$/.test(action.href) ? action.href : safeLink(action.href));
      if (!href) continue;
      anchor.href = href;
      anchor.textContent = action.label;
      anchor.dataset.button = 'secondary';
      if (action.href.startsWith('https:')) {
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
      }
      links.append(anchor);
    }
    bubble.append(links);
  }
  content.append(author, bubble);
  row.append(content);
  chatMessages.append(row);
  return row;
}

const pharmacistStates = {
  ready: 'Ready for your question',
  composing: 'Ready when you are',
  thinking: 'Preparing your reply',
  replying: 'Reply ready'
};
let activeChatRequest = null;
const sendChat = chatForm.querySelector('button[type=submit]');
let portraitTimer;

function setChatBusy(busy) {
  sendChat.disabled = busy;
  sendChat.setAttribute('aria-busy', String(busy));
  sendChat.textContent = busy ? 'Sending…' : 'Send';
}

function setPharmacistState(state) {
  clearTimeout(portraitTimer);
  chatStatus.textContent = pharmacistStates[state];
  pharmacistPortrait.dataset.state = state;
}

function setPharmacistInputState() {
  setPharmacistState(chatInput.value.trim() ? 'composing' : 'ready');
}

function showPharmacistReply(answer) {
  const { replies, actions } = answer;
  const reply = addChatMessage(replies, 'assistant', actions);
  chatMessages.scrollTop += reply.getBoundingClientRect().top - chatMessages.getBoundingClientRect().top - 14;
  if (answer.allowFeedback) {
    const feedback = document.createElement('button');
    feedback.type = 'button';
    feedback.className = 'chat-feedback';
    feedback.dataset.button = 'tertiary';
    feedback.textContent = 'Suggest this topic for review';
    feedback.title = 'Sends only a topic and catalogue product references. Your message is not submitted.';
    feedback.addEventListener('click', async () => {
      feedback.disabled = true;
      try { feedback.textContent = await assistant.suggest(answer); }
      catch { feedback.textContent = 'Could not send topic. Click to retry.'; feedback.disabled = false; }
    });
    reply.querySelector('.chat-bubble').append(feedback);
  }
  setPharmacistState('replying');
  portraitTimer = setTimeout(setPharmacistInputState, 1400);
}

chatInput.addEventListener('input', () => {
  if (!activeChatRequest) setPharmacistInputState();
});

async function askDek450(question) {
  const cleanQuestion = question.trim();
  if (!cleanQuestion || activeChatRequest) return;

  const request = new AbortController();
  activeChatRequest = request;
  setChatBusy(true);
  addChatMessage([cleanQuestion], 'user');
  chatMessages.scrollTop = chatMessages.scrollHeight;
  chatInput.value = '';
  chatReset.hidden = false;

  setPharmacistState('thinking');
  let answer;
  try {
    answer = await assistant.answer(cleanQuestion, request.signal);
  } catch {
    answer = { replies: ['The assistant is temporarily unavailable. Please call the pharmacy or try again.'], actions: [{ label: 'Call 050 211 3175', href: 'tel:+233502113175' }] };
  }
  if (request.signal.aborted || !answer) return;
  activeChatRequest = null;
  setChatBusy(false);
  showPharmacistReply(answer);
}

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  askDek450(chatInput.value);
  chatInput.focus();
});

chatPrompts.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-question]');
  if (button) askDek450(button.dataset.question);
});

chatReset.addEventListener('click', () => {
  activeChatRequest?.abort();
  activeChatRequest = null;
  setChatBusy(false);
  setPharmacistState('ready');
  chatMessages.replaceChildren(welcomeMessage.cloneNode(true));
  chatMessages.scrollTop = 0;
  chatInput.value = '';
  assistant.reset();
  chatReset.hidden = true;
  chatInput.focus();
});

document.querySelectorAll('[data-motion]').forEach((button) => {
  const preview = button.closest('figure').querySelector('.motion-preview');
  const still = preview.getAttribute('src');
  const subject = button.closest('figcaption').querySelector('strong').textContent.toLowerCase();

  function setPreviewLabel(label) {
    button.textContent = label;
    button.setAttribute('aria-label', `${label} of ${subject}`);
  }

  button.addEventListener('click', () => {
    if (button.getAttribute('aria-disabled') === 'true') return;

    button.setAttribute('aria-disabled', 'true');
    setPreviewLabel('Loading preview…');

    const finish = (message) => {
      preview.src = still;
      button.removeAttribute('aria-disabled');
      setPreviewLabel(message);
    };

    const reset = new AbortController();
    preview.addEventListener('load', () => {
      reset.abort();
      setPreviewLabel('Playing preview…');
      window.setTimeout(() => finish('Replay preview'), 2100);
    }, { once: true, signal: reset.signal });

    preview.addEventListener('error', () => {
      reset.abort();
      finish('Retry preview');
    }, { once: true, signal: reset.signal });

    const source = new URL(button.dataset.motion, document.baseURI);
    source.searchParams.set('play', String(Date.now()));
    preview.src = source.href;
  });
});
