import { execFile, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ShopError } from './store.js';

export const localModel = {
  file: 'ggml-small-q5_1.bin',
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin?download=true',
  sha256: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb'
};

const inputFormat = { webm: 'matroska', ogg: 'ogg', m4a: 'mov', wav: 'wav' };
const languageCode = { 'en-IN': 'en', 'hi-IN': 'hi', hinglish: 'auto' };

export function supportsLocalVoice(ffmpeg = 'ffmpeg') {
  const probe = spawnSync(ffmpeg, ['-hide_banner', '-filters'], { windowsHide: true, encoding: 'utf8', timeout: 3000 });
  return probe.status === 0 && /^\s*\S{2,3}\s+whisper\s/mu.test(probe.stdout);
}

export function createLocalVoice(modelDirectory, ffmpeg = process.env.SHOP_FFMPEG || 'ffmpeg') {
  if (!existsSync(join(modelDirectory, localModel.file)) || !supportsLocalVoice(ffmpeg)) return null;

  let busy = false;
  return async ({ audio, format, language, signal }) => {
    if (busy) throw new ShopError(429, 'The speech engine is processing a command. Try again in a moment.');

    const filter = [
      'atrim=end=11',
      'aresample=16000',
      'aformat=channel_layouts=mono',
      `whisper=model=${localModel.file}:language=${languageCode[language]}:queue=12:use_gpu=0:destination=-:format=text`
    ].join(',');
    const args = [
      '-hide_banner', '-loglevel', 'error', '-nostdin',
      '-protocol_whitelist', 'pipe', '-f', inputFormat[format], '-i', 'pipe:0',
      '-vn', '-af', filter, '-f', 'null', '-'
    ];
    busy = true;
    try {
      return await new Promise((resolve, reject) => {
        const child = execFile(ffmpeg, args, {
          cwd: modelDirectory, encoding: 'utf8', timeout: 40000, maxBuffer: 65536, windowsHide: true, signal
        }, (error, text) => {
          if (error?.killed || error?.name === 'AbortError') {
            reject(new ShopError(504, 'Speech recognition timed out. Try a shorter command.'));
          } else if (error) {
            reject(new ShopError(422, 'Local voice couldn’t read that recording. Try again or type your search.'));
          } else {
            resolve(text.trim().replace(/\s+/gu, ' '));
          }
        });
        child.stdin.on('error', () => { /* The process reports an unreadable input through its exit status. */ });
        child.stdin.end(audio);
      });
    } finally {
      busy = false;
    }
  };
}
