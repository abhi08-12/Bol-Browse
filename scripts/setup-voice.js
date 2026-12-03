import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { localModel, supportsLocalVoice } from '../server/local-voice.js';

const directory = fileURLToPath(new URL('../data/voice/', import.meta.url));
const path = join(directory, localModel.file);

async function matchesModel(file) {
  const hash = createHash('sha256');
  try {
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    return hash.digest('hex') === localModel.sha256;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

if (!supportsLocalVoice(process.env.SHOP_FFMPEG || 'ffmpeg')) {
  throw new Error('Install an FFmpeg build with the whisper audio filter and add it to PATH. See the README for Windows setup.');
}

if (await matchesModel(path)) {
  console.log('Local voice is ready. Start or restart the shop.');
} else {
  await mkdir(directory, { recursive: true });
  const temporary = `${path}.${randomUUID()}.part`;
  try {
    console.log('Downloading the multilingual speech model (approximately 190 MB)…');
    const response = await fetch(localModel.url, { signal: AbortSignal.timeout(300000) });
    if (!response.ok || !response.body) throw new Error(`The speech model download returned HTTP ${response.status}.`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary, { flags: 'wx' }));
    if (!await matchesModel(temporary)) throw new Error('The downloaded speech model failed its integrity check.');
    await rename(temporary, path);
    console.log('Local voice is ready. Start or restart the shop.');
  } finally {
    await rm(temporary, { force: true });
  }
}
