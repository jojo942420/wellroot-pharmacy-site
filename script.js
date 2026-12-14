document.querySelector('#year').textContent = new Date().getFullYear();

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
