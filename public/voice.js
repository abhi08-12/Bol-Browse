const BrowserRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const AudioContext = window.AudioContext || window.webkitAudioContext;
const formats = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];

export const browserVoiceAvailable = Boolean(BrowserRecognition);
export const recorderAvailable = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

const browserErrors = {
  'not-allowed': 'Microphone permission was denied. You can still type your search.',
  'service-not-allowed': 'Browser voice is unavailable. You can still type your search.',
  'audio-capture': 'No working microphone was found.',
  'no-speech': 'No speech was detected. Try again or type your search.',
  'language-not-supported': 'This browser does not recognize that voice language.',
  network: 'The browser speech service could not connect. Try typing your search.'
};

export function createSpeechPauseDetector() {
  let previousTime;
  let lastSpeech = 0;
  let spokenFor = 0;
  return (time, level) => {
    const elapsed = previousTime === undefined ? 0 : Math.min(100, time - previousTime);
    previousTime = time;
    if (level >= 0.015) {
      spokenFor += elapsed;
      lastSpeech = time;
    }
    return spokenFor >= 180 && time - lastSpeech >= 1400;
  };
}

function monitorMicrophone(stream, onLevel, onPause) {
  if (!AudioContext) return null;
  let context;
  try {
    context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const shouldEnd = createSpeechPauseDetector();
    void context.resume().catch(() => {});
    const interval = setInterval(() => {
      if (context.state !== 'running') return;
      analyser.getFloatTimeDomainData(samples);
      const power = samples.reduce((sum, value) => sum + value * value, 0);
      const level = Math.sqrt(power / samples.length);
      onLevel(level);
      if (shouldEnd(performance.now(), level)) onPause();
    }, 50);
    return () => {
      clearInterval(interval);
      source.disconnect();
      void context.close().catch(() => {});
      onLevel(null);
    };
  } catch {
    if (context) void context.close().catch(() => {});
    return null;
  }
}

export function createVoice({ onStatus, onTranscript, onLevel = () => {}, transcribe }) {
  let active = null;

  function releaseMeter(task) {
    task.releaseMeter?.();
    task.releaseMeter = null;
  }

  function finish(task, message, error = false, alternate = false) {
    if (active !== task) return;
    clearTimeout(task.timer);
    releaseMeter(task);
    task.stream?.getTracks().forEach((track) => track.stop());
    active = null;
    onStatus('idle', message, error, alternate);
  }

  function complete(task, transcript) {
    if (active !== task) return;
    if (!transcript?.trim()) {
      finish(task, 'No speech was detected. Try again or type your search.', true);
      return;
    }
    finish(task, 'Applying your command…');
    onTranscript(transcript.trim().slice(0, 250));
  }

  function startBrowser(task, language) {
    if (!BrowserRecognition || language === 'hinglish') {
      finish(task, 'Choose Indian English or Hindi for browser voice, or type your search.', true);
      return;
    }
    try {
      const recognition = new BrowserRecognition();
      task.recognition = recognition;
      recognition.lang = language;
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onstart = () => {
        if (active !== task) return;
        onStatus('listening', 'Listening… Say what you’d like to find.');
        task.timer = setTimeout(() => stop(task), 10000);
      };
      recognition.onresult = (event) => complete(task, Array.from(event.results).map((entry) => entry[0].transcript).join(' '));
      recognition.onerror = ({ error }) => finish(task, browserErrors[error] ?? 'Voice search isn’t available right now. You can type your search.', true);
      recognition.onend = () => finish(task, 'No speech was detected. Try again or type your search.', true);
      recognition.start();
    } catch {
      finish(task, 'Browser voice did not start. Try typing your search.', true);
    }
  }

  async function startRecording(task, language) {
    if (!recorderAvailable) {
      finish(task, 'This browser cannot record audio here. Try browser voice or type your search.', true, browserVoiceAvailable);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
      if (active !== task) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      task.stream = stream;
      const mimeType = formats.find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64000 });
      task.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => finish(task, 'Recording stopped unexpectedly. Try again.', true, browserVoiceAvailable);
      recorder.onstop = async () => {
        if (active !== task) return;
        clearTimeout(task.timer);
        releaseMeter(task);
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type });
        if (!blob.size) {
          finish(task, 'No audio was recorded. Try again.', true);
          return;
        }
        try {
          task.upload = new AbortController();
          const { transcript } = await transcribe(blob, language, task.upload.signal);
          complete(task, transcript);
        } catch (error) {
          finish(task, error.message, true, browserVoiceAvailable);
        }
      };
      recorder.start();
      task.releaseMeter = monitorMicrophone(stream, onLevel, () => stop(task));
      onStatus('listening', task.releaseMeter ? 'Listening… Pause or tap Stop listening when you’re done.' : 'Listening… Tap again when you’re done.');
      task.timer = setTimeout(() => stop(task), 10000);
    } catch (error) {
      const message = ['NotAllowedError', 'SecurityError'].includes(error.name)
        ? 'Microphone permission was denied. You can still type your search.'
        : 'The microphone is unavailable. Check your connection or type your search.';
      finish(task, message, true);
    }
  }

  function stop(task) {
    if (active !== task) return;
    clearTimeout(task.timer);
    releaseMeter(task);
    onStatus('processing', 'Understanding your command…');
    if (task.recorder?.state === 'recording') task.recorder.stop();
    else if (task.recognition) task.recognition.stop();
  }

  return {
    start({ backend, language }) {
      if (active) {
        if (active.recorder?.state === 'recording' || active.recognition) stop(active);
        return;
      }
      const task = {};
      active = task;
      onStatus('requesting', 'Waiting for the microphone…');
      if (backend) void startRecording(task, language);
      else startBrowser(task, language);
    },
    cancel() {
      if (!active) return;
      const task = active;
      finish(task, 'Use your mic or type a search below.');
      task.upload?.abort();
      if (task.recorder?.state === 'recording') task.recorder.stop();
      task.recognition?.abort();
    }
  };
}
