import { alreadyRunning, configuredPort, requestStop } from '../server/control.js';

try {
  const port = configuredPort();
  if (await requestStop(port)) {
    console.log('Bol & Browse stopped.');
  } else if (port && await alreadyRunning(`http://localhost:${port}/`)) {
    throw new Error('This running copy does not support the stop launcher. Press Ctrl+C in its server window, then use start.bat.');
  } else {
    console.log('Bol & Browse is already stopped for the configured port.');
  }
} catch (error) {
  console.error(`Could not stop Bol & Browse: ${error.message}`);
  process.exitCode = 1;
}
