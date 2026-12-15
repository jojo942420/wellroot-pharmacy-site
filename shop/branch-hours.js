import { refreshLiveCatalogue } from './live-catalogue.js?v=instant-1';

export function showBranchHours(branches) {
  const byBranch = new Map([...branches].map(branch => [branch.id, branch]));
  for (const label of document.querySelectorAll('[data-branch-hours]')) {
    const hours = byBranch.get(label.dataset.branchHours)?.hours;
    if (typeof hours === 'string' && hours.trim()) label.textContent = hours;
  }
}

if (document.querySelector('script[src*="branch-hours.js"]')) {
  refreshLiveCatalogue().then(catalogue => showBranchHours(catalogue.branches)).catch(() => {});
}
