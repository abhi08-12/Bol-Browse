// Runs the existing Express API (server/index.js) on a Netlify Server.
// Static files in public/ are served by Netlify's CDN, so this only handles /api/*.
import { createServer } from 'node:http';
import { onShutdown } from '@netlify/server';
import { createApp } from '../../server/index.js';

// Only /tmp is writable on Netlify. The SQLite file is per instance and resets when the
// instance stops (after idling or on a new deploy), so bags and demo orders are temporary.
const { app, store } = createApp({
  dbPath: process.env.SHOP_DB_PATH || '/tmp/bol-and-browse.sqlite',
  // FFmpeg/Whisper aren't available on Netlify. Voice uses Sarvam when SARVAM_API_KEY is set,
  // otherwise the browser's own speech recognition.
  localVoice: null
});

onShutdown(async ({ drained }) => {
  await drained;
  store.close();
});

export const config = { path: '/api/*' };

export default createServer(app);
