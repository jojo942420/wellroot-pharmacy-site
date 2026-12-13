import { createAssistant, sensitiveQuestion, TOPICS } from './engine.js';
import { loadCatalogue } from '../shop/model.js';

const API = 'https://api-v2.appdeploy.ai/app/dek450-owner-dashboard-2p5vp7';
export function connectAssistant() {
  const assistant = createAssistant();
  let catalogue;
  let knowledge = [];
  let knowledgeAvailable = false;
  let loadedAt = 0;
  let selectedBranch = '';
  async function refresh() {
    const now = Date.now();
    if (catalogue && now - loadedAt < 60000) return;
    const [products, reviewed] = await Promise.allSettled([
      loadCatalogue({ allowUnavailableStock: true }),
      fetch(API + '/api/assistant/knowledge', { cache: 'no-store', signal: AbortSignal.timeout(6000), referrerPolicy: 'no-referrer' }).then(response => {
        if (!response.ok) throw new Error('Reviewed answers unavailable');
        return response.json();
      }),
    ]);
    catalogue = products.status === 'fulfilled' ? products.value : { items: [], entries: new Map(), delivery: {}, availabilityUnavailable: true };
    catalogue.published = { ...Object.fromEntries(catalogue.entries), _delivery: catalogue.delivery };
    knowledgeAvailable = reviewed.status === 'fulfilled';
    knowledge = knowledgeAvailable && Array.isArray(reviewed.value.faqs) ? reviewed.value.faqs : [];
    loadedAt = now;
  }
  return {
    reset() { assistant.reset(); },
    async answer(question, signal) {
      if (sensitiveQuestion(question)) return assistant.answer(question);
      await refresh();
      if (signal.aborted) return null;
      const branch = document.querySelector('#branch')?.value;
      if (branch !== selectedBranch) { assistant.setBranch(branch); selectedBranch = branch; }
      const answer = assistant.answer(question, {
        ...catalogue, faqs: knowledge, branch,
        productId: document.querySelector('[data-product-id]')?.dataset.productId,
      });
      answer.allowFeedback = !answer.escalation;
      if (answer.matched) return answer;
      try {
        const response = await fetch(API + '/api/assistant/answer', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question, productIds: answer.productIds, branch: answer.branch }),
          signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]), referrerPolicy: 'no-referrer', credentials: 'omit',
        });
        if (!response.ok) throw new Error('Research unavailable');
        const research = await response.json();
        if (!Array.isArray(research.replies) || !Array.isArray(research.actions)) throw new Error('Invalid research response');
        if (Array.isArray(research.productIds) && research.productIds.length) {
          assistant.setProducts(research.productIds.filter(id => catalogue.items.some(item => item.id === id)));
        }
        return { ...answer, ...research, allowFeedback: true };
      } catch {
        return { ...answer, replies: [...answer.replies, knowledgeAvailable
          ? 'External research is temporarily unavailable. You can try again or call the pharmacy.'
          : 'Reviewed answers are temporarily unavailable. Store information remains available.'], allowFeedback: true };
      }
    },
    async suggest(answer) {
      const topic = TOPICS.includes(answer.gap) ? answer.gap : 'unclear-question';
      const response = await fetch(API + '/api/assistant/gap', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, productIds: answer.productIds || [] }),
        signal: AbortSignal.timeout(8000), referrerPolicy: 'no-referrer', credentials: 'omit',
      });
      if (!response.ok) throw new Error('The topic could not be saved. Try again.');
      return 'Topic sent for review. Your message and personal details were not included.';
    },
  };
}
