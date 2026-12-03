import { browserVoiceAvailable, createVoice, recorderAvailable } from './voice.js';

const select = (selector, context = document) => context.querySelector(selector);
const searchInput = select('#search-query');
const grid = select('#product-grid');
const bagDialog = select('#bag-dialog');
const productDialog = select('#product-dialog');
const filterDialog = select('#filters-dialog');
const language = select('#voice-language');
const voiceButton = select('#voice-button');
const voiceStatus = select('#voice-status');
const fallbackButton = select('#browser-voice');
const filterForm = select('#filter-form');
const emptyFilters = { q: '', category: '', audience: '', material: '', fit: '', color: '', colorOptions: '', size: '', minPrice: null, maxPrice: null, sort: 'featured' };
const state = {
  config: null, filters: { ...emptyFilters }, products: [], suggestions: [], suggestionKind: null,
  previews: new Map(), cart: { items: [], count: 0, totalPaise: 0 }, detail: null, order: null
};
const priceFormat = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const formatPrice = (paise) => priceFormat.format(paise / 100);
const escape = (input) => String(input).replace(/[&<>"']/gu, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const colorName = (key) => state.config.colors[key]?.name ?? key;
const selectedColors = () => (state.filters.colorOptions || state.filters.color).split(',').filter(Boolean);
const photoAlt = (item, color = item.photoColor) => `${item.name} in ${colorName(color).toLowerCase()}`;
let latestSearch = 0;
let latestCommand = 0;
let toastTimer;
let cartBusy = false;
let checkoutKey;
let voiceFromDetail = false;
let speechPhase = 'idle';

async function api(url, { json, ...options } = {}) {
  const response = await fetch(url, {
    ...options,
    ...(json === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) })
  });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.error || 'The request could not be completed.'), { status: response.status });
  return body;
}

function notify(message) {
  const toast = select('#toast');
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.dataset.visible = 'true';
  toastTimer = setTimeout(() => { toast.dataset.visible = 'false'; }, 3400);
}

function jumpToCatalog() {
  select('#catalog').scrollIntoView({ block: 'start', behavior: 'instant' });
}

function setVoiceStatus(phase, message, error = false, alternate = false) {
  speechPhase = phase;
  if (phase === 'processing' && state.config?.speechEngine === 'local') {
    message = 'Recognizing your speech on this computer…';
  }
  voiceStatus.textContent = message;
  voiceStatus.dataset.error = String(error);
  fallbackButton.hidden = !alternate;
  select('#cancel-voice').hidden = phase === 'idle';
  voiceButton.dataset.state = phase;
  const buttonText = { idle: 'Tap to speak', requesting: 'Opening mic…', listening: 'Stop listening', processing: 'Processing…' }[phase];
  select('#voice-button-label').textContent = buttonText;
  select('use', voiceButton).setAttribute('href', phase === 'listening' ? '#i-stop' : '#i-mic');
  const busy = phase === 'processing' || phase === 'requesting';
  voiceButton.disabled = busy;
  language.disabled = phase !== 'idle';
  const detailButton = select('#detail-voice');
  if (detailButton) {
    detailButton.innerHTML = `${icon(phase === 'listening' ? 'stop' : 'mic')} ${phase === 'idle' ? 'Say a color or size' : buttonText}`;
    detailButton.disabled = busy;
    select('#detail-voice-status').textContent = voiceFromDetail ? message : '';
    select('#detail-browser-voice').hidden = !alternate;
    select('#detail-cancel-voice').hidden = phase === 'idle';
  }
}

const voice = createVoice({
  onStatus: setVoiceStatus,
  onLevel: (level) => {
    voiceButton.dataset.metered = String(level !== null);
    if (level !== null) voiceButton.style.setProperty('--voice-level', (0.35 + Math.min(1, level * 16)).toFixed(2));
  },
  onTranscript: (transcript) => {
    void runCommand(transcript, true);
  },
  transcribe: (blob, voiceLanguage, signal) => api(`/api/voice?language=${encodeURIComponent(voiceLanguage)}`, {
    method: 'POST', headers: { 'Content-Type': blob.type }, body: blob, signal
  })
});

function startVoice(fromDetail = false, forceBrowser = false) {
  if (!state.config) {
    setVoiceStatus('idle', 'The shop is still loading. Try again in a moment.');
    return;
  }
  if (speechPhase === 'idle') voiceFromDetail = fromDetail;
  const backend = state.config.speechEngine !== 'browser' && recorderAvailable && !forceBrowser;
  if (!backend && !browserVoiceAvailable) {
    setVoiceStatus('idle', 'Voice is unavailable in this browser. You can still type your search.', true);
    return;
  }
  let chosen = language.value;
  if (!backend && chosen === 'hinglish') {
    language.value = 'en-IN';
    chosen = language.value;
  }
  voice.start({ backend, language: chosen });
}

function swatch(color, selected = false) {
  const { hex, name } = state.config.colors[color];
  return `<span class="mini-swatch" style="--swatch:${hex}" data-selected="${selected}" title="${escape(name)}"></span>`;
}

function photoFor(product, color) {
  const src = product.images?.[color] ?? product.image;
  const shownColor = src === product.image ? product.photoColor : color;
  return { src, alt: photoAlt(product, shownColor), shownColor };
}

async function transitionPhoto(container, product, color) {
  const { src, alt, shownColor } = photoFor(product, color);
  container.dataset.requestedPhoto = src;
  const current = select('img:last-of-type', container);
  if (current.getAttribute('src') === src) return;
  const next = new Image(current.width, current.height);
  next.alt = alt;
  next.src = src;
  try {
    await next.decode();
  } catch {
    if (container.isConnected && container.dataset.requestedPhoto === src) notify('That color photo couldn’t load. Try the swatch again.');
    return;
  }
  if (!container.isConnected || container.dataset.requestedPhoto !== src) return;
  next.className = 'photo-arriving';
  current.setAttribute('aria-hidden', 'true');
  container.append(next);
  const caption = select('.photo-caption', container);
  if (caption) caption.textContent = colorName(shownColor);
  next.addEventListener('animationend', () => current.remove(), { once: true });
  setTimeout(() => current.remove(), 300);
}

function renderProducts() {
  const count = state.products.length;
  const hasSuggestions = state.suggestions.length > 0;
  const spellingSuggestions = state.suggestionKind === 'spelling';
  select('#result-count').textContent = hasSuggestions
    ? `0 exact matches · ${state.suggestions.length} ${state.suggestions.length === 1 ? 'suggestion' : 'suggestions'}`
    : `${count} ${count === 1 ? 'product' : 'products'}`;
  const emptyNotice = count ? '' : `<div class="empty-state">
      <h3>${hasSuggestions ? 'No exact matches' : 'No matching products'}</h3>
      <p>${spellingSuggestions ? 'Possible spelling matches for your search are shown below.'
        : hasSuggestions ? `The suggestions below match your filters without the search text “${escape(state.filters.q)}”.`
        : 'Change your search or filters and try again.'}</p>
      <div class="empty-actions">
        ${hasSuggestions && !spellingSuggestions ? '<button type="button" class="outline-button" data-remove="q">Apply filters only</button>' : ''}
        <button type="button" class="outline-button" data-show-all>Clear filters</button>
      </div>
    </div>`;
  const displayedProducts = count ? state.products : state.suggestions;
  const activeColors = selectedColors();
  grid.innerHTML = emptyNotice + displayedProducts.map((product, index) => {
    const productColors = [...new Set(product.variants.filter(({ stock }) => stock > 0).map(({ color }) => color))];
    const matching = matchingVariants(product);
    const preferredColor = matching.some(({ color }) => color === product.photoColor) ? product.photoColor : matching[0]?.color;
    const previewColor = state.previews.get(product.slug) ?? preferredColor ?? product.photoColor;
    const photo = photoFor(product, previewColor);
    const slug = escape(product.slug);
    const name = escape(product.name);
    return `<article class="product-card" style="--delay:${Math.min(index, 5) * 35}ms">
      <button class="product-media" type="button" data-product="${slug}" aria-label="View ${name}">
        <img src="${photo.src}" alt="${escape(photo.alt)}" width="720" height="900"${index > 3 ? ' loading="lazy"' : ''}>
      </button>
      <button class="icon-button product-quick" type="button" data-product="${slug}" aria-label="Choose options for ${name}">${icon('plus')}</button>
      <div class="product-meta">
        <span class="product-category">${escape(state.config.categories[product.category])}</span>
        <button class="product-name" type="button" data-product="${slug}">${name}</button>
        <span class="price product-price">${formatPrice(product.pricePaise)}</span>
        <div class="swatch-row" role="group" aria-label="Preview colors for ${name}">
          ${productColors.map((color) => `<button type="button" class="card-swatch" data-preview="${slug}" data-preview-color="${color}" aria-label="Preview ${escape(colorName(color))}" aria-pressed="${color === previewColor}">${swatch(color, activeColors.includes(color))}</button>`).join('')}
        </div>
      </div>
    </article>`;
  }).join('');
}

function renderFilters() {
  const catalogCategories = select('#category-list');
  if (!catalogCategories.childElementCount) {
    catalogCategories.innerHTML = [['', 'All products'], ...Object.entries(state.config.categories)].map(([key, name]) =>
      `<button type="button" data-category="${key}" aria-pressed="false">${escape(name)}</button>`
    ).join('');
  }
  for (const button of catalogCategories.children) button.setAttribute('aria-pressed', String(button.dataset.category === state.filters.category));
  for (const link of document.querySelectorAll('.main-nav a')) {
    if (link.dataset.category === state.filters.category) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
  select('#sort').value = state.filters.sort;
  const labels = {
    q: state.filters.q,
    audience: state.config.audiences[state.filters.audience],
    material: state.config.materials[state.filters.material],
    fit: state.config.fits[state.filters.fit],
    color: state.filters.color && colorName(state.filters.color),
    colorOptions: state.filters.colorOptions && selectedColors().map(colorName).join(' or '),
    size: state.filters.size,
    minPrice: state.filters.minPrice === null ? '' : `From ${formatPrice(state.filters.minPrice * 100)}`,
    maxPrice: state.filters.maxPrice === null ? '' : `Up to ${formatPrice(state.filters.maxPrice * 100)}`
  };
  const tray = select('#active-filters');
  const active = Object.entries(labels).filter(([, value]) => value);
  const filterCount = select('#filter-count');
  filterCount.hidden = active.length === 0;
  filterCount.textContent = active.length;
  select('#open-filters').setAttribute('aria-label', active.length ? `Filters, ${active.length} active` : 'Filters');
  tray.hidden = active.length === 0;
  tray.innerHTML = active.map(([key, label]) =>
    `<button class="filter-chip" type="button" data-remove="${key}" aria-label="Remove ${escape(label)} filter">${escape(label)} ${icon('close')}</button>`
  ).join('');
}

async function updateProducts(filters = state.filters, { scroll = false } = {}) {
  const request = ++latestSearch;
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value !== null));
  grid.setAttribute('aria-busy', 'true');
  try {
    const response = await api(`/api/products?${params}`);
    if (request !== latestSearch) return false;
    state.filters = response.filters;
    state.products = response.products;
    state.suggestions = response.suggestions ?? [];
    state.suggestionKind = response.suggestionKind;
    state.previews.clear();
    renderFilters();
    renderProducts();
    if (scroll) jumpToCatalog();
    return true;
  } catch (error) {
    if (request === latestSearch) {
      if (!state.config || !grid.querySelector('.product-card')) showCatalogError(error.message);
      else notify(error.message);
    }
    return false;
  } finally {
    if (request === latestSearch) grid.setAttribute('aria-busy', 'false');
  }
}

function showCatalogError(message) {
  grid.setAttribute('aria-busy', 'false');
  grid.innerHTML = `<div class="empty-state"><h3>The collection couldn’t load</h3><p>${escape(message)}</p><button class="outline-button" type="button" data-retry>Try again</button></div>`;
}

async function runCommand(transcript, spoken = false) {
  const entered = transcript.trim();
  if (!entered || !state.config) return;
  if (spoken && !productDialog.open) searchInput.value = entered;
  const request = ++latestCommand;
  try {
    const reply = await api('/api/commands', {
      method: 'POST',
      json: { transcript: entered, filters: state.filters, productCategory: state.detail?.product.category }
    });
    if (request !== latestCommand) return;
    if (reply.action === 'cart') {
      openBag();
      setVoiceStatus('idle', spoken ? `Heard “${entered}”` : 'Bag opened.');
      return;
    }
    if (reply.action === 'add') {
      await addByCommand();
      return;
    }
    if (reply.action === 'clarify') {
      setVoiceStatus('idle', reply.message, true);
      return;
    }
    if (reply.action === 'variant' && state.detail) {
      const message = selectVariant(reply);
      const { color, size } = state.detail;
      setVoiceStatus('idle', message || `${colorName(color)}${size ? `, size ${size}` : ' selected. Choose a size.'}`, Boolean(message));
      return;
    }
    productDialog.close();
    if (spoken) searchInput.value = entered;
    const updated = await updateProducts(reply.filters, { scroll: true });
    if (request !== latestCommand || !updated) return;
    const count = state.products.length;
    const matching = count
      ? `Found ${count} ${count === 1 ? 'product' : 'products'}.`
      : state.suggestionKind === 'spelling' ? 'No exact matches. See possible spelling matches.'
      : state.suggestions.length ? 'No exact matches. See suggestions that match your filters.' : 'No products matched.';
    showVoiceTranscript(spoken ? entered : '');
    setVoiceStatus('idle', spoken ? `Heard “${entered}” · ${matching}` : matching);
  } catch (error) {
    if (request === latestCommand) setVoiceStatus('idle', error.message, true);
  }
}

function showVoiceTranscript(transcript) {
  select('#catalog-transcript').hidden = !transcript;
  select('#catalog-transcript-text').textContent = transcript ? `Heard “${transcript}”` : '';
}

function matchingVariants(product) {
  const { size } = state.filters;
  const colors = selectedColors();
  return product.variants.filter((variant) => variant.stock > 0 && (!colors.length || colors.includes(variant.color)) && (!size || variant.size === size));
}

function selectedVariant() {
  const detail = state.detail;
  return detail?.product.variants.find((variant) => variant.stock > 0 && variant.color === detail.color && variant.size === detail.size);
}

async function addByCommand() {
  const selected = selectedVariant();
  if (selected) {
    await addToCart(selected.id);
  } else if (state.detail) {
    setVoiceStatus('idle', 'Choose a color and size before adding this item.');
  } else if (state.products.length === 1) {
    const [product] = state.products;
    const variants = matchingVariants(product);
    if (variants.length === 1) await addToCart(variants[0].id);
    else await openProduct(product.slug, 'Choose a color and size before adding this item.');
  } else {
    setVoiceStatus('idle', 'Open a product or narrow your results first so we know what to add.');
  }
}

async function openProduct(slug, message = '') {
  const product = state.products.find((item) => item.slug === slug)
    ?? state.suggestions.find((item) => item.slug === slug)
    ?? await api(`/api/products/${encodeURIComponent(slug)}`);
  const previewColor = state.previews.get(slug);
  const variants = previewColor
    ? product.variants.filter((variant) => variant.stock > 0 && variant.color === previewColor)
    : matchingVariants(product);
  const preferredColor = previewColor || state.filters.color || product.photoColor;
  const color = variants.find((variant) => variant.color === preferredColor)?.color
    ?? variants[0]?.color
    ?? product.photoColor;
  const colorMatches = variants.filter((variant) => variant.color === color);
  const size = colorMatches.length === 1
    ? colorMatches[0].size
    : colorMatches.find((variant) => variant.size === state.filters.size)?.size ?? '';
  state.detail = { product, color, size };
  renderDetail();
  if (!productDialog.open) productDialog.showModal();
  if (message) select('#detail-message').textContent = message;
}

function selectVariant({ color, size }) {
  const { product, color: previousColor, size: previousSize } = state.detail;
  const chosenColor = color || previousColor;
  const available = product.variants.filter((variant) => variant.color === chosenColor && variant.stock > 0);
  if (!available.length) return `${colorName(chosenColor)} is unavailable for this product.`;
  if (size && !available.some((variant) => variant.size === size)) {
    return `Size ${size} is unavailable in ${colorName(chosenColor).toLowerCase()}. Available sizes: ${available.map((variant) => variant.size).join(', ')}.`;
  }
  const keepSize = available.some((variant) => variant.size === previousSize);
  const chosenSize = size || (keepSize ? previousSize : available.length === 1 ? available[0].size : '');
  state.detail = { product, color: chosenColor, size: chosenSize };
  renderDetail();
  return '';
}

function renderDetail() {
  const { product, color, size } = state.detail;
  const availableColors = [...new Set(product.variants.map((variant) => variant.color))];
  const colorVariants = product.variants.filter((variant) => variant.color === color);
  const photo = photoFor(product, color);
  const detail = select('#product-detail');
  const current = select('.detail-image', detail);
  const keepPhoto = current?.dataset.slug === product.slug;
  const canUseVoice = browserVoiceAvailable || (state.config.speechEngine !== 'browser' && recorderAvailable);
  detail.innerHTML = `<div class="detail-layout">
    <div class="detail-image" data-slug="${escape(product.slug)}">
      ${keepPhoto ? '' : `<img src="${photo.src}" alt="${escape(photo.alt)}" width="720" height="900">
        <p class="photo-caption">${escape(colorName(photo.shownColor))}</p>`}
    </div>
    <div class="detail-body">
      <p class="detail-category">${escape(state.config.categories[product.category])}${product.audience ? ` · ${escape(state.config.audiences[product.audience])}` : ''}</p>
      <h2 id="product-heading">${escape(product.name)}</h2>
      <p class="price detail-price">${formatPrice(product.pricePaise)}</p>
      <p class="detail-description">${escape(product.description)}</p>
      ${product.source ? `<p class="photo-credit">Reference photo by <a href="${escape(product.source.url)}" target="_blank" rel="noopener noreferrer">${escape(product.source.author)} on Pexels</a> · ${escape(product.source.license)}</p>` : ''}
      <fieldset class="variant-group"><legend>Color · ${escape(colorName(color))}</legend><div class="variant-items">
        ${availableColors.map((key) => `<button class="variant-button variant-color" type="button" data-color="${key}" aria-label="${escape(colorName(key))}" aria-pressed="${key === color}" ${product.variants.some((v) => v.color === key && v.stock > 0) ? '' : 'disabled'}>${swatch(key)}</button>`).join('')}
      </div></fieldset>
      <fieldset class="variant-group"><legend>Size${size ? ` · ${escape(size)}` : ''}</legend><div class="variant-items">
        ${colorVariants.map((variant) => `<button class="variant-button" type="button" data-size="${variant.size}" aria-pressed="${variant.size === size}" ${variant.stock > 0 ? '' : 'disabled'}>${escape(variant.size)}</button>`).join('')}
      </div></fieldset>
      <div class="detail-action">
        <button type="button" id="add-item" class="primary-button"${selectedVariant() ? '' : ' disabled'}>${icon('bag')} ${selectedVariant() ? 'Add to bag' : 'Choose a size'}</button>
      </div>
      <p class="form-message" id="detail-message" role="status"></p>
      <button type="button" id="detail-voice" class="outline-button detail-voice"${canUseVoice ? '' : ' hidden'}>${icon('mic')} Say a color or size</button>
      <button type="button" id="detail-browser-voice" class="link-button" hidden>Try browser voice</button>
      <button type="button" id="detail-cancel-voice" class="link-button" hidden>Cancel</button>
      <p id="detail-voice-status" class="voice-status" role="status"></p>
    </div>
  </div>`;
  if (keepPhoto) {
    select('.detail-image', detail).replaceWith(current);
    void transitionPhoto(current, product, color);
  }
  if (speechPhase !== 'idle') setVoiceStatus(speechPhase, voiceStatus.textContent);
}

function setCart(cart) {
  const count = select('#bag-count');
  if (cart.count > state.cart.count) {
    count.dataset.updated = 'true';
    count.addEventListener('animationend', () => { delete count.dataset.updated; }, { once: true });
  }
  state.cart = cart;
  count.textContent = cart.count;
  select('#open-bag').setAttribute('aria-label', `Bag, ${cart.count} ${cart.count === 1 ? 'item' : 'items'}`);
  if (bagDialog.open) renderBag();
}

function openBag() {
  if (productDialog.open) productDialog.close();
  if (filterDialog.open) filterDialog.close();
  state.order = null;
  select('#bag-message').textContent = '';
  renderBag();
  if (!bagDialog.open) bagDialog.showModal();
}

async function addToCart(variantId) {
  if (cartBusy) return;
  cartBusy = true;
  const button = select('#add-item');
  if (button) button.disabled = true;
  try {
    setCart(await api('/api/cart/items', { method: 'POST', json: { variantId, quantity: 1 } }));
    productDialog.close();
    setVoiceStatus('idle', 'Added to your bag.');
    notify('Added to your bag');
  } catch (error) {
    const message = select('#detail-message');
    if (productDialog.open && message) message.textContent = error.message;
    else setVoiceStatus('idle', error.message, true);
  } finally {
    cartBusy = false;
    if (button?.isConnected) button.disabled = !selectedVariant();
  }
}

function renderBag() {
  const content = select('#bag-content');
  if (state.order) {
    content.innerHTML = `<div class="order-done"><span class="order-icon">${icon('check')}</span><h3>Demo order placed</h3>
      <p>Order #${escape(state.order.id.slice(0, 8).toUpperCase())} · ${formatPrice(state.order.totalPaise)}</p>
      <p>Your order is saved. No payment was collected.</p>
      <button class="primary-button" type="button" data-close="bag-dialog">Continue shopping</button></div>`;
    return;
  }
  if (!state.cart.items.length) {
    content.innerHTML = `<div class="empty-state"><h3>Your bag is empty</h3><p>Choose a product and size to get started.</p>
      <button class="outline-button" type="button" data-close="bag-dialog">Keep browsing</button></div>`;
    return;
  }
  content.innerHTML = state.cart.items.map((item) => {
    const id = item.variantId;
    const name = escape(item.name);
    return `<article class="cart-item">
      <img src="${item.image}" alt="${escape(photoAlt(item))}" width="70" height="80">
      <div><h3>${name}</h3><p>${escape(colorName(item.color))} · ${escape(item.size)}</p><div class="quantity">
        <button class="icon-button" type="button" data-quantity="${item.quantity - 1}" data-item="${id}" aria-label="Decrease quantity of ${name}">${icon('minus')}</button>
        <span>${item.quantity}</span>
        <button class="icon-button" type="button" data-quantity="${item.quantity + 1}" data-item="${id}" aria-label="Increase quantity of ${name}" ${item.quantity >= item.stock ? 'disabled' : ''}>${icon('plus')}</button>
        <button class="link-button" type="button" data-quantity="0" data-item="${id}" aria-label="Remove ${name}">Remove</button>
      </div></div><span class="price">${formatPrice(item.pricePaise * item.quantity)}</span>
    </article>`;
  }).join('') + `<div class="bag-summary"><div class="bag-total"><span>Subtotal</span><span>${formatPrice(state.cart.totalPaise)}</span></div>
    <p>Demo checkout saves your order without taking payment.</p><button type="button" id="checkout" class="primary-button">Place demo order</button></div>`;
}

async function changeQuantity(button) {
  if (cartBusy) return;
  cartBusy = true;
  const { item, quantity } = button.dataset;
  select('#bag-message').textContent = '';
  button.disabled = true;
  try {
    setCart(await api(`/api/cart/items/${item}`, { method: 'PATCH', json: { quantity: Number(quantity) } }));
    const target = select(`[data-item="${item}"]:not(:disabled)`, bagDialog) ?? select('#checkout', bagDialog) ?? select('[data-close]', bagDialog);
    target?.focus();
  } catch (error) {
    select('#bag-message').textContent = error.message;
  } finally {
    cartBusy = false;
    if (button.isConnected) button.disabled = false;
  }
}

async function placeOrder(button) {
  if (cartBusy) return;
  cartBusy = true;
  button.disabled = true;
  select('#bag-message').textContent = '';
  checkoutKey ||= crypto.randomUUID();
  try {
    const { order, cart } = await api('/api/checkout', { method: 'POST', json: { key: checkoutKey } });
    checkoutKey = undefined;
    state.order = order;
    setCart(cart);
    select('.order-done button', bagDialog)?.focus();
    void updateProducts();
  } catch (error) {
    if (error.status === 409) checkoutKey = undefined;
    select('#bag-message').textContent = error.message;
  } finally {
    cartBusy = false;
    if (button.isConnected) button.disabled = false;
  }
}

function chooseCategory(category) {
  voice.cancel();
  showVoiceTranscript('');
  searchInput.value = '';
  void updateProducts({ ...emptyFilters, category }, { scroll: true });
}

function openFilters() {
  voice.cancel();
  const { audience, material, fit, color, colorOptions, size, minPrice, maxPrice } = state.filters;
  const colorFilter = select('#filter-color');
  select('[data-color-list]', colorFilter)?.remove();
  if (colorOptions) {
    const option = new Option(selectedColors().map(colorName).join(' or '), colorOptions);
    option.dataset.colorList = '';
    colorFilter.add(option);
  }
  for (const [key, value] of Object.entries({ audience, material, fit, color: colorOptions || color, size, minPrice, maxPrice })) {
    filterForm.elements.namedItem(key).value = value ?? '';
  }
  select('#filter-message').textContent = '';
  filterDialog.showModal();
}

searchInput.form.addEventListener('submit', (event) => {
  event.preventDefault();
  voice.cancel();
  showVoiceTranscript('');
  if (searchInput.value.trim()) void runCommand(searchInput.value);
  else void updateProducts({ ...emptyFilters }, { scroll: true });
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !productDialog.open && speechPhase !== 'idle') voice.cancel();
});
voiceButton.addEventListener('click', () => startVoice());
fallbackButton.addEventListener('click', () => startVoice(false, true));
select('#cancel-voice').addEventListener('click', () => voice.cancel());
select('#edit-transcript').addEventListener('click', () => {
  searchInput.focus();
  searchInput.select();
});
select('#focus-search').addEventListener('click', () => searchInput.focus());
select('#open-bag').addEventListener('click', openBag);
select('#open-filters').addEventListener('click', openFilters);
select('#sort').addEventListener('change', (event) => {
  voice.cancel();
  void updateProducts({ ...state.filters, sort: event.target.value });
});
filterForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(filterForm));
  values.colorOptions = values.color.includes(',') ? values.color : '';
  if (values.colorOptions) values.color = '';
  values.minPrice = values.minPrice === '' ? null : Number(values.minPrice);
  values.maxPrice = values.maxPrice === '' ? null : Number(values.maxPrice);
  if (values.minPrice !== null && values.maxPrice !== null && values.minPrice > values.maxPrice) {
    select('#filter-message').textContent = 'The minimum price must be lower than the maximum.';
    return;
  }
  filterDialog.close();
  void updateProducts({ ...state.filters, ...values });
});
select('#reset-filters').addEventListener('click', () => {
  filterDialog.close();
  chooseCategory('');
});
productDialog.addEventListener('close', () => {
  if (productDialog.open) return;
  state.detail = null;
  if (voiceFromDetail && speechPhase !== 'idle') voice.cancel();
  voiceFromDetail = false;
});
window.addEventListener('pagehide', () => voice.cancel());

document.addEventListener('click', (event) => {
  const button = event.target.closest('button, a[data-category]');
  if (!button) return;
  const { category, example, product, remove, color, size, quantity, close } = button.dataset;
  if (close) select(`#${close}`).close();
  if (category !== undefined) {
    event.preventDefault();
    chooseCategory(category);
  }
  if (example) {
    voice.cancel();
    searchInput.value = example;
    void runCommand(example);
  }
  if (product) void openProduct(product).catch((error) => notify(error.message));
  if (remove) void updateProducts({ ...state.filters, [remove]: emptyFilters[remove] });
  if (Object.hasOwn(button.dataset, 'showAll')) chooseCategory('');
  if (Object.hasOwn(button.dataset, 'retry')) void initialize();
  if (button.dataset.preview) {
    const { preview: slug, previewColor } = button.dataset;
    const product = [...state.products, ...state.suggestions].find((item) => item.slug === slug);
    if (product) {
      const card = button.closest('.product-card');
      state.previews.set(slug, previewColor);
      for (const swatchButton of card.querySelectorAll('.card-swatch')) {
        swatchButton.setAttribute('aria-pressed', String(swatchButton === button));
      }
      void transitionPhoto(select('.product-media', card), product, previewColor);
    }
  }
  if (state.detail && (color || size)) {
    const message = selectVariant({ color, size });
    if (message) select('#detail-message').textContent = message;
    select(color ? `[data-color="${color}"]` : `[data-size="${size}"]`, productDialog)?.focus({ preventScroll: true });
  }
  if (button.id === 'detail-voice') startVoice(true);
  if (button.id === 'detail-browser-voice') startVoice(true, true);
  if (button.id === 'detail-cancel-voice') voice.cancel();
  if (button.id === 'add-item' && selectedVariant()) void addToCart(selectedVariant().id);
  if (quantity !== undefined) void changeQuantity(button);
  if (button.id === 'checkout') void placeOrder(button);
});

async function initialize() {
  try {
    state.config = await api('/api/config');
    const engine = state.config.speechEngine;
    if (engine !== 'browser' && recorderAvailable) {
      select('option[value="hinglish"]', language).disabled = false;
      if (engine === 'sarvam') language.value = 'hinglish';
      voiceStatus.textContent = engine === 'local'
        ? 'Voice works offline on this computer.'
        : 'Voice clips are sent to Sarvam for transcription.';
    } else if (browserVoiceAvailable) {
      voiceStatus.textContent = 'Browser voice supports Indian English and Hindi.';
    } else {
      voiceStatus.textContent = 'Type your search to browse the collection.';
    }
    select('#filter-audience').innerHTML = '<option value="">Everyone</option>' + Object.entries(state.config.audiences).map(([key, label]) =>
      `<option value="${key}">${escape(label)}</option>`
    ).join('');
    for (const [id, field, any] of [['filter-material', 'materials', 'Any material'], ['filter-fit', 'fits', 'Any fit']]) {
      select(`#${id}`).innerHTML = `<option value="">${any}</option>` + Object.entries(state.config[field]).map(([key, label]) =>
        `<option value="${key}">${escape(label)}</option>`
      ).join('');
    }
    select('#filter-color').innerHTML = '<option value="">Any color</option>' + Object.entries(state.config.colors).map(([key, value]) =>
      `<option value="${key}">${escape(value.name)}</option>`
    ).join('');
    select('#filter-size').innerHTML = '<option value="">Any size</option>' + state.config.sizes.map((size) =>
      `<option value="${size}">${escape(size)}</option>`
    ).join('');
    renderFilters();
    await Promise.all([
      updateProducts(),
      api('/api/cart').then(setCart).catch((error) => notify(error.message))
    ]);
  } catch (error) {
    showCatalogError(error.message);
  }
}

void initialize();
