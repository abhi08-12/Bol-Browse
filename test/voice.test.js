import assert from 'node:assert/strict';
import { test } from 'node:test';

let recognition;
class MockRecognition {
  start() {
    recognition = this;
    this.onstart();
  }
}

globalThis.window = { SpeechRecognition: MockRecognition, MediaRecorder: class {} };
Object.defineProperty(globalThis, 'navigator', {
  value: {
    mediaDevices: {
      async getUserMedia() {
        throw new DOMException('Permission denied', 'NotAllowedError');
      }
    }
  },
  configurable: true
});

const { createSpeechPauseDetector, createVoice } = await import('../public/voice.js');

test('the microphone pause detector needs speech before ending a recording', () => {
  const quiet = createSpeechPauseDetector();
  for (let time = 0; time <= 2000; time += 50) assert.equal(quiet(time, 0.001), false);
  const detectPause = createSpeechPauseDetector();
  for (let time = 0; time <= 350; time += 50) assert.equal(detectPause(time, 0.03), false);
  assert.equal(detectPause(1200, 0.001), false);
  assert.equal(detectPause(1750, 0.001), true);
});

test('microphone denial returns to idle and leaves typed search available', async () => {
  const statuses = [];
  const idle = Promise.withResolvers();
  const voice = createVoice({
    onStatus: (phase, message, error) => {
      statuses.push({ phase, message, error });
      if (phase === 'idle') idle.resolve();
    },
    onTranscript: () => assert.fail('Denied recordings should not produce a transcript'),
    transcribe: () => assert.fail('Denied recordings should not be uploaded')
  });
  voice.start({ backend: true, language: 'hinglish' });
  await idle.promise;
  assert.deepEqual(statuses.map(({ phase }) => phase), ['requesting', 'idle']);
  assert.match(statuses[1].message, /type your search/i);
  assert.equal(statuses[1].error, true);
});

test('browser recognition uses the chosen locale and emits the transcript once', () => {
  const phases = [];
  const transcripts = [];
  const voice = createVoice({
    onStatus: (phase) => phases.push(phase),
    onTranscript: (transcript) => transcripts.push(transcript)
  });
  voice.start({ backend: false, language: 'hi-IN' });
  assert.equal(recognition.lang, 'hi-IN');
  recognition.onresult({ results: [[{ transcript: 'नीला कुर्ता दिखाओ' }]] });
  recognition.onend();
  assert.deepEqual(phases, ['requesting', 'listening', 'idle']);
  assert.deepEqual(transcripts, ['नीला कुर्ता दिखाओ']);
});
