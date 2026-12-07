import { branches, branchKeys, canRequest, loadCatalogue, matches, node, readDelivery } from '../shop/model.js?v=2';

const byId = id => document.getElementById(id);
const editor = byId('editor');
const status = byId('owner-status');
const prepare = byId('prepare');
const copy = byId('copy');
const output = byId('output');

function numeric(labelText, value, options) {
  const label = node('label', labelText);
  const input = node('input');
  input.type = 'number';
  input.min = options.min;
  input.max = options.max;
  input.step = options.step;
  input.value = value ?? '';
  label.append(input);
  return { label, input };
}

function init({ items, entries, delivery }) {
  function invalidateDraft() {
    byId('output-label').hidden = true;
    copy.disabled = true;
    status.textContent = 'Changes are ready to prepare.';
  }

  const deliveryFields = new Map();
  for (const branch of branchKeys) {
    const settings = delivery[branch];
    const fieldset = node('fieldset');
    fieldset.append(node('legend', branches[branch]));
    const enableLabel = node('label', 'Accept delivery requests', 'eligible');
    const enable = node('input');
    enable.type = 'checkbox';
    enable.checked = settings.enabled;
    enableLabel.prepend(enable);
    const fee = numeric('Estimated fee (GH₵)', settings.feePesewas === null ? null : settings.feePesewas / 100, {
      min: '0', max: '100000', step: '.01',
    });
    const areaLabel = node('label', 'Coverage areas');
    const areas = node('input');
    areas.type = 'text';
    areas.maxLength = 600;
    areas.placeholder = 'Leave blank to confirm by WhatsApp';
    areas.value = settings.areas.join(', ');
    areaLabel.append(areas);
    fieldset.append(enableLabel, fee.label, areaLabel);
    fieldset.addEventListener('input', invalidateDraft);
    deliveryFields.set(branch, { enable, fee: fee.input, areas });
    byId('delivery-settings').append(fieldset);
  }

  const rows = new Map();
  byId('item-count').textContent = items.length;

  function metrics() {
    byId('stock-count').textContent = items.filter(item =>
      branchKeys.some(branch => entries.get(item.id).stock[branch] !== null)
    ).length;
    byId('pickup-count').textContent = items.filter(item =>
      branchKeys.some(branch => canRequest(item, entries.get(item.id), branch))
    ).length;
  }

  for (const item of items) {
    const entry = entries.get(item.id);
    const row = node('article', '', 'editor-row');
    const info = node('div');
    info.append(node('h3', item.name), node('p', item.category, 'secondary'));
    const details = node('a', 'View product page');
    details.href = '../products/' + encodeURIComponent(item.id) + '.html';
    info.append(details);
    const price = numeric('Price (GH₵)', entry.pricePesewas === null ? null : entry.pricePesewas / 100, {
      min: '.01', max: '100000', step: '.01',
    });
    const stocks = branchKeys.map(branch => numeric(branches[branch] + ' quantity', entry.stock[branch], {
      min: '0', max: '9999', step: '1',
    }));
    const pickup = node('input');
    pickup.type = 'checkbox';
    pickup.checked = entry.pickup;
    const eligibility = item.retailPickup ? node('label', 'Enable pickup and delivery requests', 'eligible')
      : node('p', 'Pharmacy enquiry only', 'secondary');
    if (item.retailPickup) eligibility.prepend(pickup);
    const availability = node('div');
    availability.append(...stocks.map(stock => stock.label));
    row.append(info, price.label, availability, eligibility);
    const fields = [price.input, ...stocks.map(x => x.input), pickup];

    row.addEventListener('input', () => {
      entry.pricePesewas = price.input.value && price.input.validity.valid
        ? Math.round(price.input.valueAsNumber * 100) : null;
      branchKeys.forEach((branch, index) => {
        const input = stocks[index].input;
        entry.stock[branch] = input.value && input.validity.valid ? input.valueAsNumber : null;
      });
      entry.pickup = item.retailPickup && pickup.checked;
      invalidateDraft();
      metrics();
    });
    editor.append(row);
    rows.set(item.id, { row, fields });
  }

  byId('owner-search').addEventListener('input', event => {
    for (const item of items) rows.get(item.id).row.hidden = !matches(item, event.target.value);
  });

  prepare.disabled = false;
  prepare.addEventListener('click', () => {
    for (const item of items) {
      const { row, fields } = rows.get(item.id);
      const invalid = fields.find(field => !field.validity.valid);
      if (invalid) {
        byId('owner-search').value = '';
        for (const part of rows.values()) part.row.hidden = false;
        row.hidden = false;
        invalid.reportValidity();
        status.textContent = 'Check the price or stock quantity for ' + item.name + '.';
        return;
      }
    }
    const updated = {};
    for (const item of items) {
      const { pricePesewas, stock, pickup } = entries.get(item.id);
      if (pricePesewas !== null || branchKeys.some(branch => stock[branch] !== null) || pickup) {
        updated[item.id] = { pricePesewas, stock, pickup };
      }
    }
    const deliveryUpdate = {};
    for (const [branch, { enable, fee, areas }] of deliveryFields) {
      if (!fee.validity.valid) {
        fee.reportValidity();
        status.textContent = 'Check the delivery fee for ' + branches[branch] + '.';
        return;
      }
      const config = readDelivery({
        enabled: enable.checked,
        feePesewas: fee.value === '' ? null : Math.round(fee.valueAsNumber * 100),
        areas: areas.value.split(','),
      });
      if (!config.enabled || config.feePesewas !== null || config.areas.length) deliveryUpdate[branch] = config;
    }
    if (Object.keys(deliveryUpdate).length) updated._delivery = deliveryUpdate;
    output.value = JSON.stringify(updated, null, 2) + '\n';
    byId('output-label').hidden = false;
    copy.disabled = false;
    status.textContent = 'Update prepared. Copy it into the GitHub editor and commit to publish.';
    output.focus();
  });

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      status.textContent = 'Update copied. Open the GitHub editor and replace the file contents.';
    } catch {
      output.focus();
      output.select();
      status.textContent = 'Use your device’s Copy command, then paste the update into the GitHub editor.';
    }
  });
  status.textContent = 'Catalogue loaded.';
  metrics();
}

loadCatalogue().then(init).catch(() => {
  status.textContent = 'The catalogue could not be loaded. Reload the page before preparing an update.';
});
