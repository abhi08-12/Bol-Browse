import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { parseCommand } from '../server/commands.js';
import { createApp } from '../server/index.js';

async function openFixture(options) {
  const { app, store } = createApp(options);
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  return {
    request: (route, options) => fetch(`http://127.0.0.1:${server.address().port}${route}`, options),
    close: async () => {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      store.close();
    }
  };
}

function send({ method = 'POST', json, cookie } = {}) {
  return {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(json ? { 'Content-Type': 'application/json' } : {})
    },
    ...(json ? { body: JSON.stringify(json) } : {})
  };
}

async function openCart(request) {
  const response = await request('/api/cart');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('set-cookie'), /HttpOnly.*SameSite=Strict/i);
  return response.headers.get('set-cookie').split(';')[0];
}

test('parses shopping commands in Indian English, Hindi and Hinglish', () => {
  const fixtures = [
    ['Show all T-shirts for men.', { category: 'tees', audience: 'men' }],
    ['Show me all tee shirts for both men and women.', { category: 'tees', audience: '' }],
    ['Do you have any women’s shirts under ₹1,500?', { category: 'shirts', audience: 'women', maxPrice: 1500 }],
    ['Gents ke liye black T-shirts dikhao, medium size', { category: 'tees', audience: 'men', color: 'black', size: 'M' }],
    ['महिलाओं के लिए सभी कुर्ते दिखाओ', { category: 'kurtas', audience: 'women' }],
    ['Show kurtas for men or women', { category: 'kurtas', audience: '' }],
    ['Black sneakers in UK size eight under two thousand rupees', { category: 'sneakers', color: 'black', size: 'UK 8', maxPrice: 2000 }],
    ['Blue kurta dikhao, medium size, 1500 ke andar', { category: 'kurtas', color: 'blue', size: 'M', maxPrice: 1500 }],
    ['काले जूते यूके साइज ८ दो हजार रुपये के अंदर दिखाओ', { category: 'sneakers', color: 'black', size: 'UK 8', maxPrice: 2000 }],
    ['मुजे नीले रंग का कुर्ता दिखाओ', { category: 'kurtas', color: 'blue' }],
    ['ब्लुग खुर्टा दिखाओ', { category: 'kurtas', color: 'blue' }],
    ['Blue Curta Dicao. Medium Size.', { category: 'kurtas', color: 'blue', size: 'M' }],
    ['Show me jeans waist 32 under ₹2,000', { category: 'jeans', size: '32', maxPrice: 2000 }],
    ['Show me blue kurtas, ५०० से ऊपर और 1500 से कम', { category: 'kurtas', color: 'blue', minPrice: 500, maxPrice: 1500 }]
  ];
  for (const [transcript, expected] of fixtures) {
    const result = parseCommand(transcript);
    assert.equal(result.action, 'search', transcript);
    assert.equal(result.filters.q, '', transcript);
    for (const [filter, value] of Object.entries(expected)) assert.equal(result.filters[filter], value, transcript);
  }
});

test('refines searches, starts fresh on new products, and handles bag commands', () => {
  const original = parseCommand('black sneakers size 8 under 2k').filters;
  const refined = parseCommand('make it blue', original).filters;
  assert.equal(refined.category, 'sneakers');
  assert.equal(refined.color, 'blue');
  assert.equal(refined.size, 'UK 8');
  assert.equal(refined.maxPrice, 2000);
  assert.equal(refined.q, '');
  assert.equal(parseCommand('sort cheapest', original).filters.sort, 'price-asc');
  assert.equal(parseCommand('show me kurtas', original).filters.maxPrice, null);
  assert.equal(parseCommand('above 2100', original).action, 'clarify');
  assert.equal(parseCommand('show all', original).filters.color, '');
  assert.equal(parseCommand('कार्ट दिखाओ').action, 'cart');
  assert.equal(parseCommand('add this').action, 'add');
});

test('category-wide voice requests browse that category, and only standalone reset commands clear the catalog', async (context) => {
  const { request, close } = await openFixture({ dbPath: ':memory:', localVoice: null });
  context.after(close);
  const previous = parseCommand('black sneakers size 8 under 2k').filters;
  for (const transcript of ['All kurtas.', 'Show me all the kurtas you have.', 'Every available kurta', 'Saare kurte dikhao', 'सभी कुर्ते दिखाओ']) {
    const command = await request('/api/commands', send({ json: { transcript, filters: previous } }));
    const { action, filters } = await command.json();
    assert.equal(action, 'search', transcript);
    assert.deepEqual(filters, { q: '', category: 'kurtas', audience: '', material: '', fit: '', color: '', colorOptions: '', size: '', minPrice: null, maxPrice: null, sort: 'featured' }, transcript);
    const search = await request(`/api/products?${new URLSearchParams({ category: filters.category, q: filters.q })}`);
    assert.deepEqual((await search.json()).products.map(({ slug }) => slug), ['indigo-kurta', 'olive-kurta', 'rose-kurta'], transcript);
  }
  assert.equal(parseCommand('Please show me all products.', previous).filters.category, '');
  assert.equal(parseCommand('Show all blue kurtas under ₹1,500', previous).filters.maxPrice, 1500);
  assert.equal(parseCommand('Show all blue kurtas under ₹1,500', previous).filters.color, 'blue');
  assert.equal(parseCommand('Show all embroidered kurtas', previous).filters.q, 'embroidered');
});

test('applies the audience filter in SQLite and keeps it on no-match suggestions', async (context) => {
  const { request, close } = await openFixture({ dbPath: ':memory:', localVoice: null });
  context.after(close);
  async function search(transcript) {
    const command = await request('/api/commands', send({ json: { transcript } }));
    const { filters } = await command.json();
    const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value !== null));
    return request(`/api/products?${params}`).then((response) => response.json());
  }

  const men = await search('Show all T-shirts for men.');
  assert.deepEqual(men.products.map(({ slug }) => slug), ['sage-tee', 'white-cotton-tee', 'black-studio-tee', 'rose-button-shirt']);
  const refined = await search('Black men’s T-shirts in size M under ₹775');
  assert.deepEqual(refined.products.map(({ slug }) => slug), ['black-studio-tee']);
  const women = await search('Show me kurtas for women');
  assert.deepEqual(women.products.map(({ slug }) => slug), ['indigo-kurta', 'rose-kurta']);
  const unisex = await search('Unisex kurtas');
  assert.deepEqual(unisex.products, []);
  assert.deepEqual(unisex.suggestions, []);

  const alternate = await search('Embroidered blue kurtas for women');
  assert.equal(alternate.filters.q, 'embroidered');
  assert.deepEqual(alternate.products, []);
  assert.deepEqual(alternate.suggestions.map(({ slug }) => slug), ['indigo-kurta']);
  assert.equal(parseCommand('Show kids T-shirts').action, 'clarify');
});

test('filters color and size on the same available variant', async (context) => {
  const { request, close } = await openFixture({ dbPath: ':memory:' });
  context.after(close);
  const matching = await request('/api/products?category=sneakers&color=black&size=UK+8&maxPrice=2000');
  assert.deepEqual((await matching.json()).products.map(({ slug }) => slug), ['midnight-runner']);
  const noCombination = await request('/api/products?category=sneakers&color=grey&size=UK+8');
  assert.deepEqual((await noCombination.json()).products, []);
  const sorted = await request('/api/products?sort=price-desc');
  const prices = (await sorted.json()).products.map(({ pricePaise }) => pricePaise);
  assert.deepEqual(prices, prices.toSorted((left, right) => right - left));
});

test('typed search handles budgets, sizes, alternatives, and spelling suggestions', async (context) => {
  const { request, close } = await openFixture({ dbPath: ':memory:', localVoice: null });
  context.after(close);
  async function search(transcript) {
    const response = await request('/api/commands', send({ json: { transcript } }));
    const { action, filters } = await response.json();
    assert.equal(action, 'search', transcript);
    const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value !== null));
    return request(`/api/products?${params}`).then((result) => result.json());
  }
  const names = (entries) => entries.map(({ slug }) => slug);

  for (const phrase of ['Women’s kurtas between ₹1,200 and ₹1,500', 'Women’s kurtas ₹1,200–₹1,500', 'Women’s kurtas 1200 se 1500 tak']) {
    const match = await search(phrase);
    assert.equal(match.filters.minPrice, 1200, phrase);
    assert.equal(match.filters.maxPrice, 1500, phrase);
    assert.deepEqual(names(match.products), ['indigo-kurta', 'rose-kurta'], phrase);
  }
  const written = await search('T-shirts between seven hundred and one thousand');
  assert.equal(written.filters.minPrice, 700);
  assert.equal(written.filters.maxPrice, 1000);
  const compact = await search('Blue jeans W32, cheapest first');
  assert.equal(compact.filters.size, '32');
  assert.equal(compact.filters.sort, 'price-asc');
  assert.deepEqual(names(compact.products), ['stone-jeans', 'indigo-straight-jeans']);
  assert.deepEqual(names((await search('Black sneakers UK 8.')).products), ['midnight-runner']);
  assert.deepEqual(names((await search('Relaxed-fit cotton tees under ₹1,000')).products), ['sage-tee']);
  const alternatives = await search('Black or white T-shirts, size M, ₹800');
  assert.equal(alternatives.filters.colorOptions, 'black,white');
  assert.deepEqual(names(alternatives.products), ['sage-tee', 'white-cotton-tee', 'black-studio-tee']);
  assert.equal(parseCommand('only blue', alternatives.filters).filters.colorOptions, '');
  const strict = await search('Grey or beige sneakers in UK 8 under 2k');
  assert.deepEqual(strict.products, []);
  assert.deepEqual(strict.suggestions, []);
  const typo = await search('midngiht runner');
  assert.deepEqual(typo.products, []);
  assert.equal(typo.suggestionKind, 'spelling');
  assert.deepEqual(names(typo.suggestions), ['midnight-runner']);
});

test('persists carts and orders across restart, checks stock, and safely retries checkout', async (context) => {
  const folder = await mkdtemp(join(tmpdir(), 'bol-shop-test-'));
  const path = join(folder, 'catalog.sqlite');
  let fixture = await openFixture({ dbPath: path });
  context.after(async () => {
    if (fixture) await fixture.close();
    await rm(folder, { recursive: true, force: true });
  });
  const customer = await openCart(fixture.request);
  const otherCustomer = await openCart(fixture.request);
  const response = await fixture.request('/api/products?category=sneakers&color=black&size=UK+8');
  const [product] = (await response.json()).products;
  const variant = product.variants.find(({ color, size }) => color === 'black' && size === 'UK 8');
  for (const cookie of [customer, otherCustomer]) {
    const add = await fixture.request('/api/cart/items', send({ cookie, json: { variantId: variant.id, quantity: variant.stock } }));
    assert.equal(add.status, 200);
    assert.equal((await add.json()).count, variant.stock);
  }
  await fixture.close();
  fixture = null;
  const olderCatalog = new DatabaseSync(path);
  olderCatalog.exec(`
    ALTER TABLE products DROP COLUMN audience;
    DELETE FROM variants WHERE product_id IN (SELECT id FROM products WHERE slug = 'heather-pullover');
    DELETE FROM products WHERE slug = 'heather-pullover';
  `);
  olderCatalog.close();
  fixture = await openFixture({ dbPath: path });
  const cart = await fixture.request('/api/cart', send({ method: 'GET', cookie: customer }));
  assert.equal((await cart.json()).count, variant.stock);
  const tagged = await fixture.request('/api/products?category=kurtas&audience=men');
  assert.deepEqual((await tagged.json()).products.map(({ slug, audience }) => [slug, audience]), [['olive-kurta', 'men']]);
  const additions = await fixture.request('/api/products?category=hoodies&color=grey&size=M');
  const [newProduct] = (await additions.json()).products;
  assert.equal(newProduct.slug, 'heather-pullover');
  assert.equal(newProduct.source.author, 'Alena Shekhovtcova');
  const key = randomUUID();
  const checkout = await fixture.request('/api/checkout', send({ cookie: customer, json: { key } }));
  const { order, cart: empty } = await checkout.json();
  assert.equal(checkout.status, 200);
  assert.equal(order.totalPaise, variant.stock * product.pricePaise);
  assert.equal(empty.count, 0);
  const rejected = await fixture.request('/api/checkout', send({ cookie: otherCustomer, json: { key: randomUUID() } }));
  assert.equal(rejected.status, 409);
  const otherCart = await fixture.request('/api/cart', send({ method: 'GET', cookie: otherCustomer }));
  assert.equal((await otherCart.json()).count, variant.stock);
  await fixture.close();
  fixture = null;
  fixture = await openFixture({ dbPath: path });
  const retry = await fixture.request('/api/checkout', send({ cookie: customer, json: { key } }));
  assert.equal((await retry.json()).order.id, order.id);
  const depleted = await fixture.request('/api/products?category=sneakers&color=black&size=UK+8');
  assert.deepEqual((await depleted.json()).products, []);
});

test('forwards Hinglish audio with the correct server-side mode and handles provider failure', async (context) => {
  let calls = 0;
  const { request, close } = await openFixture({
    dbPath: ':memory:',
    sarvamKey: 'example-test-key',
    localVoice: null,
    speechFetch: async (url, { headers, body }) => {
      calls++;
      assert.equal(url, 'https://api.sarvam.ai/speech-to-text');
      assert.equal(headers['api-subscription-key'], 'example-test-key');
      assert.equal(body.get('model'), 'saaras:v4');
      assert.equal(body.get('mode'), 'codemix');
      assert.equal(body.get('language_code'), 'unknown');
      assert.equal(body.get('file').type, 'audio/webm');
      return calls === 1
        ? Response.json({ transcript: 'नीला kurta दिखाओ' })
        : Response.json({ error: 'Provider is busy' }, { status: 429 });
    }
  });
  context.after(close);
  const audio = { method: 'POST', headers: { 'Content-Type': 'audio/webm;codecs=opus' }, body: new Uint8Array([1, 2, 3]) };
  const transcription = await request('/api/voice?language=hinglish', audio);
  assert.deepEqual(await transcription.json(), { transcript: 'नीला kurta दिखाओ' });
  const failed = await request('/api/voice?language=hinglish', audio);
  assert.equal(failed.status, 429);
  const command = await request('/api/commands', send({ json: { transcript: 'नीला kurta दिखाओ' } }));
  assert.equal((await command.json()).filters.category, 'kurtas');
});

test('keeps typed commands available when neither speech provider is configured', async (context) => {
  const { request, close } = await openFixture({ dbPath: ':memory:', sarvamKey: '', localVoice: null });
  context.after(close);
  const config = await request('/api/config');
  assert.equal((await config.json()).speechEngine, 'browser');
  const response = await request('/api/voice?language=hi-IN', { method: 'POST', headers: { 'Content-Type': 'audio/webm' }, body: 'sample' });
  assert.equal(response.status, 503);
  const command = await request('/api/commands', send({ json: { transcript: 'blue kurta' } }));
  assert.equal((await command.json()).filters.color, 'blue');
});

test('routes browser audio to the local engine without a cloud key', async (context) => {
  const { request, close } = await openFixture({
    dbPath: ':memory:',
    sarvamKey: '',
    localVoice: async ({ audio, format, language }) => {
      assert.deepEqual([...audio], [1, 2, 3]);
      assert.equal(format, 'webm');
      assert.equal(language, 'hi-IN');
      return 'ग्रे हूडी दिखाओ';
    },
    speechFetch: () => assert.fail('Local processing should make no provider request')
  });
  context.after(close);
  const config = await request('/api/config');
  assert.equal((await config.json()).speechEngine, 'local');
  const response = await request('/api/voice?language=hi-IN', {
    method: 'POST', headers: { 'Content-Type': 'audio/webm;codecs=opus' }, body: new Uint8Array([1, 2, 3])
  });
  assert.equal(response.status, 200);
  const recognized = await response.json();
  const { filters } = parseCommand(recognized.transcript);
  assert.equal(filters.category, 'hoodies');
  assert.equal(filters.color, 'grey');
});

test('supports the added colors, sizes, and categories in voice queries', () => {
  const pink = parseCommand('gulabi kurta dikhao').filters;
  assert.equal(pink.category, 'kurtas');
  assert.equal(pink.color, 'pink');
  const tote = parseCommand('show me a beige canvas tote in one size').filters;
  assert.equal(tote.category, 'bags');
  assert.equal(tote.size, 'One size');
  assert.equal(tote.material, 'canvas');
  const jacket = parseCommand('show blue denim jackets').filters;
  assert.equal(jacket.category, 'jackets');
  assert.equal(jacket.material, 'denim');
});

test('every seeded color has a photo and carts use the selected variant image', async (context) => {
  const { request, close } = await openFixture({ dbPath: ':memory:', localVoice: null });
  context.after(close);
  const { products } = await request('/api/products').then((response) => response.json());
  for (const product of products) {
    const paths = new Set(Object.values(product.images));
    assert.equal(paths.size, new Set(product.variants.map(({ color }) => color)).size, product.slug);
    for (const path of paths) assert.equal((await request(path, { method: 'HEAD' })).status, 200, path);
  }
  const kurta = products.find(({ slug }) => slug === 'olive-kurta');
  const beige = kurta.variants.find(({ color, size }) => color === 'beige' && size === 'M');
  const cart = await request('/api/cart/items', send({ json: { variantId: beige.id, quantity: 1 } }));
  assert.equal((await cart.json()).items[0].image, '/images/olive-kurta-beige.webp');
});

test('spoken material and fit filters and product variant selections stay distinct', () => {
  const { filters } = parseCommand('ढीले सूती कुर्ते 1500 रुपये तक');
  assert.equal(filters.material, 'cotton');
  assert.equal(filters.fit, 'relaxed');
  assert.equal(filters.category, 'kurtas');
  assert.equal(filters.maxPrice, 1500);
  const heard = parseCommand('Relaxed Fit Quatton Quartas under 1500 rupees.').filters;
  assert.equal(heard.q, '');
  assert.equal(heard.material, 'cotton');
  assert.equal(heard.category, 'kurtas');
  assert.deepEqual(parseCommand('Change the color to beige, size medium', {}, 'kurtas'), {
    action: 'variant', color: 'beige', size: 'M'
  });
  assert.deepEqual(parseCommand('Bage, size medium', {}, 'kurtas'), { action: 'variant', color: 'beige', size: 'M' });
  assert.equal(parseCommand('Maroon, size M', {}, 'kurtas').action, 'clarify');
  assert.equal(parseCommand('Show black sneakers', {}, 'kurtas').action, 'search');
});

test('a cloud speech outage retries the same recording locally', async (context) => {
  const { request, close } = await openFixture({
    dbPath: ':memory:',
    sarvamKey: 'example-test-key',
    speechFetch: async () => new Response('', { status: 429 }),
    localVoice: async ({ audio, format, language }) => {
      assert.deepEqual([...audio], [1, 2, 3]);
      assert.equal(format, 'webm');
      assert.equal(language, 'hinglish');
      return 'Cotton kurta dikhao';
    }
  });
  context.after(close);
  const response = await request('/api/voice?language=hinglish', {
    method: 'POST', headers: { 'Content-Type': 'audio/webm' }, body: new Uint8Array([1, 2, 3])
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { transcript: 'Cotton kurta dikhao' });
});
