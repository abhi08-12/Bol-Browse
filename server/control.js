import { createHash } from 'node:crypto';
import { createConnection, createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const shopId = createHash('sha256').update(project).digest('hex');

export function configuredPort() {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('Set PORT to a whole number from 0 to 65535 in .env, or remove it to use port 3000.');
  }
  return port;
}

function controlAddress(port) {
  return ['', '', '.', 'pipe', `bol-and-browse-${shopId}-${port}`].join('\\');
}

export async function alreadyRunning(url) {
  try {
    const result = await fetch(`${url}api/health`, { signal: AbortSignal.timeout(1500) });
    return result.ok && (await result.json()).shopId === shopId;
  } catch {
    return false;
  }
}

export function listenForStop(port, stop) {
  const control = createServer((socket) => {
    socket.setEncoding('utf8');
    socket.setTimeout(1500, () => socket.destroy());
    socket.on('error', () => socket.destroy());
    let command = '';
    socket.on('data', (chunk) => {
      command += chunk;
      if (command.length > 5) return socket.destroy();
      if (!command.endsWith('\n')) return;
      if (command !== 'stop\n') return socket.destroy();
      socket.setTimeout(0);
      socket.removeAllListeners('data');
      void stop().then(
        () => socket.end('stopped\n'),
        () => socket.end('error\n')
      );
    });
  });
  control.on('error', (error) => console.error(`The stop launcher is unavailable: ${error.message}`));
  control.listen(controlAddress(port));
  return control;
}

export function requestStop(port) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(controlAddress(port));
    let reply = '';
    socket.setEncoding('utf8');
    socket.setTimeout(10000, () => socket.destroy(new Error('The shop took too long to confirm shutdown.')));
    socket.once('connect', () => socket.write('stop\n'));
    socket.on('data', (chunk) => {
      reply += chunk;
      if (reply.length > 32) socket.destroy(new Error('The shop returned an invalid shutdown response.'));
    });
    socket.once('error', (error) => {
      if (error.code === 'ENOENT' || error.code === 'ECONNREFUSED') resolve(false);
      else reject(error);
    });
    socket.once('end', () => {
      if (reply === 'stopped\n') resolve(true);
      else reject(new Error('The shop could not confirm a clean shutdown.'));
    });
  });
}
