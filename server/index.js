import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { audiences, categories, colors, fits, materials, sizes } from './catalog.js';
import { cleanFilters, parseCommand } from './commands.js';
import { alreadyRunning, configuredPort, listenForStop, project, shopId } from './control.js';
import { createLocalVoice } from './local-voice.js';
import { openStore, ShopError } from './store.js';

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/iu;
const audioFormats = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav'
};
const voiceModes = {
  hinglish: { locale: 'unknown', mode: 'codemix' },
  'en-IN': { locale: 'en-IN', mode: 'transcribe' },
  'hi-IN': { locale: 'hi-IN', mode: 'transcribe' }
};

export function createApp({
  dbPath = process.env.SHOP_DB_PATH || resolve(project, 'data', 'bol-and-browse.sqlite'),
  sarvamKey = process.env.SARVAM_API_KEY?.trim(),
  localVoice = createLocalVoice(resolve(project, 'data', 'voice')),
  speechFetch = globalThis.fetch
} = {}) {
  const store = openStore(dbPath);
  const speechEngine = sarvamKey ? 'sarvam' : localVoice ? 'local' : 'browser';
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(req.method) && req.get('sec-fetch-site') === 'cross-site') {
      return next(new ShopError(403, 'Open the shop directly to continue.'));
    }
    next();
  });
  app.use('/api', express.json({ limit: '8kb' }));

  function sessionId(req, res, next) {
    const current = req.headers.cookie?.match(/(?:^|;\s*)bol_session=([^;]*)/u)?.[1];
    if (current && uuid.test(current)) {
      req.shopSession = current;
    } else {
      req.shopSession = randomUUID();
      res.cookie('bol_session', req.shopSession, {
        secure: req.secure, httpOnly: true, sameSite: 'strict', maxAge: 90 * 24 * 3600 * 1000
      });
    }
    next();
  }

  app.get('/api/health', (_req, res) => res.json({ shopId }));
  app.get('/api/config', (_req, res) => res.json({ categories, audiences, colors, materials, fits, sizes, speechEngine }));
  app.get('/api/products', (req, res) => {
    const filters = cleanFilters(req.query);
    const products = store.search(filters);
    const { q, category, audience, material, fit, color, colorOptions, size, minPrice, maxPrice } = filters;
    const hasStructuredFilters = category || audience || material || fit || color || colorOptions || size || minPrice !== null || maxPrice !== null;
    const spelling = !products.length && q ? store.search(filters, { allowTypos: true }) : [];
    const suggestions = !products.length && q && hasStructuredFilters && !spelling.length
      ? store.search({ ...filters, q: '' }) : spelling;
    const suggestionKind = spelling.length ? 'spelling' : suggestions.length ? 'filters' : null;
    res.json({ filters, products, suggestions, suggestionKind });
  });
  app.get('/api/products/:slug', (req, res) => {
    const product = store.product(req.params.slug);
    if (!product) throw new ShopError(404, 'This product could not be found.');
    res.json(product);
  });
  app.post('/api/commands', (req, res) => {
    const { transcript, filters, productCategory } = req.body ?? {};
    if (typeof transcript !== 'string' || !transcript.trim() || transcript.length > 250) {
      throw new ShopError(400, 'Enter a command up to 250 characters.');
    }
    res.json(parseCommand(transcript, cleanFilters(filters ?? {}), Object.hasOwn(categories, productCategory) ? productCategory : ''));
  });

  app.post('/api/voice', express.raw({ type: ['audio/*'], limit: '2mb' }), async (req, res) => {
    if (speechEngine === 'browser') throw new ShopError(503, 'Local voice is not set up. Try browser voice or type your search.');
    const language = typeof req.query.language === 'string' ? req.query.language : '';
    const mode = Object.hasOwn(voiceModes, language) ? voiceModes[language] : null;
    const type = req.get('content-type')?.split(';')[0].trim().toLowerCase();
    const extension = Object.hasOwn(audioFormats, type) ? audioFormats[type] : null;
    if (!mode || !extension || !Buffer.isBuffer(req.body) || !req.body.length) {
      throw new ShopError(400, 'The recording could not be read. Try recording another short command.');
    }
    const controller = new AbortController();
    const abort = () => controller.abort();
    res.once('close', abort);
    const transcribeLocal = () => localVoice({ audio: req.body, format: extension, language, signal: controller.signal });
    try {
      let transcript;
      if (speechEngine === 'local') {
        transcript = await transcribeLocal();
      } else {
        const form = new FormData();
        form.append('file', new Blob([req.body], { type }), `command.${extension}`);
        form.append('model', 'saaras:v4');
        form.append('language_code', mode.locale);
        form.append('mode', mode.mode);
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
        let failure;
        try {
          const response = await speechFetch('https://api.sarvam.ai/speech-to-text', {
            method: 'POST', headers: { 'api-subscription-key': sarvamKey }, body: form, signal
          });
          if (response.ok) {
            transcript = (await response.json())?.transcript;
          } else {
            failure = response.status === 429
              ? new ShopError(429, 'The speech service is busy. Try again shortly or type your search.')
              : new ShopError(502, 'Speech transcription is unavailable. Try browser voice or type your search.');
          }
        } catch {
          failure = new ShopError(502, 'Speech transcription is unavailable. Try browser voice or type your search.');
        }
        if (controller.signal.aborted) return;
        if (failure && !localVoice) throw failure;
        if (failure) transcript = await transcribeLocal();
      }
      if (controller.signal.aborted) return;
      const cleaned = typeof transcript === 'string' ? transcript.trim().slice(0, 250) : '';
      if (!cleaned) throw new ShopError(422, 'No speech was detected. Try speaking closer to the microphone.');
      res.json({ transcript: cleaned });
    } finally {
      res.off('close', abort);
    }
  });

  app.use(['/api/cart', '/api/checkout'], sessionId);
  app.get('/api/cart', (req, res) => res.json(store.cart(req.shopSession)));
  app.post('/api/cart/items', (req, res) => {
    const { variantId, quantity = 1 } = req.body ?? {};
    res.json(store.changeCart(req.shopSession, variantId, quantity, true));
  });
  app.patch('/api/cart/items/:id', (req, res) => {
    res.json(store.changeCart(req.shopSession, Number(req.params.id), req.body?.quantity));
  });
  app.post('/api/checkout', (req, res) => {
    const { key } = req.body ?? {};
    if (typeof key !== 'string' || !uuid.test(key)) throw new ShopError(400, 'A valid checkout reference is required.');
    const order = store.checkout(req.shopSession, key);
    res.json({ order, cart: store.cart(req.shopSession) });
  });

  app.use('/api', (_req, _res, next) => next(new ShopError(404, 'This endpoint could not be found.')));
  app.use(express.static(resolve(project, 'public')));
  app.use((error, _req, res, _next) => {
    const status = error instanceof ShopError ? error.status : error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
    const message = error instanceof ShopError ? error.message : {
      413: 'The request is too large. Try a shorter command.',
      400: 'The request could not be read.',
      500: 'Something went wrong. Please try again.'
    }[status];
    if (status === 500) console.error(error);
    res.status(status).json({ error: message });
  });
  return { app, store };
}

function showShop(url) {
  if (!process.argv.includes('--open') || process.platform !== 'win32') return;
  const browser = spawn('cmd.exe', ['/d', '/c', 'start', '""', url], {
    windowsVerbatimArguments: true,
    windowsHide: true,
    stdio: 'ignore'
  });
  browser.on('error', () => console.log(`Open the shop in your browser at ${url}.`));
  browser.on('exit', (code) => {
    if (code) console.log(`Open the shop in your browser at ${url}.`);
  });
}

function startShop() {
  const port = configuredPort();
  const { app, store } = createApp();
  const server = createServer(app);
  let control;
  let shutdown;
  function stop() {
    if (shutdown) return shutdown;
    control?.close();
    shutdown = new Promise((resolve, reject) => {
      const deadline = setTimeout(() => server.closeAllConnections(), 5000);
      server.close((error) => {
        clearTimeout(deadline);
        try {
          store.close();
          if (error) throw error;
          console.log('Bol & Browse stopped.');
          resolve();
        } catch (failure) {
          console.error(`Shutdown failed: ${failure.message}`);
          process.exitCode = 1;
          reject(failure);
        }
      });
    });
    return shutdown;
  }
  server.once('error', async (error) => {
    store.close();
    const url = `http://localhost:${port}/`;
    if (error.code === 'EADDRINUSE' && await alreadyRunning(url)) {
      console.log(`Bol & Browse is already running at ${url}`);
      showShop(url);
      return;
    }
    console.error(error.code === 'EADDRINUSE'
      ? `Port ${port} is already in use. Set a different PORT in .env and run the launcher again.`
      : `Could not start Bol & Browse: ${error.message}`);
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => void stop().catch(() => {}));
  }
  server.listen(port, 'localhost', () => {
    const url = `http://localhost:${server.address().port}/`;
    if (process.platform === 'win32') control = listenForStop(port, stop);
    console.log(`Bol & Browse is ready at ${url}`);
    console.log('Keep this window open while shopping. Use stop.bat or press Ctrl+C to stop the server.');
    showShop(url);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    startShop();
  } catch (error) {
    console.error(`Could not start Bol & Browse: ${error.message}`);
    process.exitCode = 1;
  }
}
