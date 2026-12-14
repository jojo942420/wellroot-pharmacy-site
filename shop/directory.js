import { productLink, watchLiveCatalogue } from './live-catalogue.js?v=instant-1';

const target = document.querySelector('.groups');
watchLiveCatalogue(({ catalogue }) => {
  if (!catalogue) return;
  const groups = new Map();
  for (const item of catalogue) {
    if (!groups.has(item.category)) groups.set(item.category, []);
    groups.get(item.category).push(item);
  }
  const focusedHref = document.activeElement?.href;
  let focused;
  const sections = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([category, items]) => {
    const section = document.createElement('section');
    const heading = document.createElement('h2');
    const list = document.createElement('ul');
    heading.textContent = category;
    for (const item of items.sort((a, b) => a.name.localeCompare(b.name))) {
      const entry = document.createElement('li');
      const anchor = document.createElement('a');
      anchor.href = productLink(item);
      anchor.textContent = item.name;
      if (anchor.href === focusedHref) focused = anchor;
      entry.append(anchor);
      list.append(entry);
    }
    section.append(heading, list);
    return section;
  });
  if (!sections.length) {
    const empty = document.createElement('p');
    empty.textContent = 'No products are currently listed.';
    sections.push(empty);
  }
  target.replaceChildren(...sections);
  focused?.focus({ preventScroll: true });
});
