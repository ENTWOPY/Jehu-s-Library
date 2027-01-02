// Created 2026-12-26. Browser speech, with one short, cancellable utterance at a time.
const messages = {
  'not-allowed': 'Your browser blocked speech. Tap Read aloud to try again.',
  'audio-busy': 'Another app is using audio. Close it and try again.',
  'audio-hardware': 'Check your audio output and try again.',
  'language-unavailable': 'Install a voice for this language or choose another voice.',
  'voice-unavailable': 'This voice is unavailable. Choose another voice.',
  'synthesis-unavailable': 'Install a speech voice on this device or try another browser.',
  network: 'This voice needs a connection. Try a local voice or reconnect.',
  interrupted: 'Speech was interrupted. Tap Read aloud to continue.',
  canceled: 'Speech stopped. Tap Read aloud to continue.',
};

// Prefer a sentence boundary. Limit uninterrupted character runs without splitting UTF-16 pairs.
function phrases(block) {
  if (!block.text?.trim()) return [];
  if (block.type === 'code') return ['Code example. See the text.'];
  const text = block.text.replace(/\s+/gu, ' ').trim();
  const result = [];
  let start = 0;
  while (start < text.length) {
    let part = text.slice(start, start + 150);
    if (start + part.length < text.length) {
      const sentence = Math.max(...['. ', '? ', '! '].map(end => part.lastIndexOf(end)));
      const space = sentence >= 0 ? sentence + 1 : part.lastIndexOf(' ');
      if (space > 0) part = part.slice(0, space);
      else if (/[\uD800-\uDBFF]$/.test(part)) part = part.slice(0, -1);
    }
    result.push(part);
    start += part.length;
    if (text[start] === ' ') start++;
  }
  return result;
}

export function createSpeech({ onChange, onPosition, onError, onVoices, onStart }) {
  // Reading must still work in browsers that restrict access to speech.
  let synth, Utterance;
  try {
    synth = globalThis.speechSynthesis;
    Utterance = globalThis.SpeechSynthesisUtterance;
  } catch { synth = null; }
  const available = Boolean(synth?.speak && synth.cancel && synth.getVoices && Utterance);
  let sections = [], voices = [], voiceURI = '', remoteAllowed = false;
  let section = 0, block = 0, parts = [], part = 0, rate = 1;
  let state = 'idle', current = null, timer, disposed = false;

  function refreshVoices() {
    if (disposed) return;
    try { voices = available ? synth.getVoices() : []; }
    catch { voices = []; }
    onVoices?.([...voices]);
  }
  if (available) synth.addEventListener?.('voiceschanged', refreshVoices);
  queueMicrotask(refreshVoices);

  function chooseVoice() {
    if (voiceURI) return voices.find(v => v.voiceURI === voiceURI && (remoteAllowed || v.localService));
    const local = voices.filter(v => v.localService);
    const english = local.filter(v => /^en(?:[-_]|$)/i.test(v.lang));
    return english.find(v => v.default) || english[0] || local.find(v => v.default) || local[0];
  }

  function change(next) {
    if (next === state) return;
    state = next;
    onChange?.(next);
  }

  function cancel() {
    clearTimeout(timer);
    if (!current) return;
    // Detach first: browsers may emit cancel/end synchronously, or long after a new play.
    current = null;
    try { synth.cancel(); }
    catch { onError?.('Your browser could not stop speech. Close the tab if audio continues.'); }
  }

  function stop() {
    cancel();
    change('idle');
  }

  function fail(message) {
    stop();
    onError?.(message);
  }

  function findBlock() {
    while (section < sections.length) {
      const blocks = sections[section].blocks;
      while (block < blocks.length) {
        parts = phrases(blocks[block]);
        if (parts.length) {
          part = 0;
          onPosition?.(section, block);
          return true;
        }
        block++;
      }
      section++;
      block = 0;
    }
    return false;
  }

  function speak() {
    if (disposed) return;
    const voice = chooseVoice();
    if (!voice) return fail(voiceURI ? messages['voice-unavailable'] :
      'No local voice available yet. Install a device voice or select an available voice.');
    try {
      const item = new Utterance(parts[part]);
      item.voice = voice;
      item.lang = voice.lang || 'en-US';
      item.rate = rate;
      current = item;
      item.onstart = () => {
        if (item === current) { clearTimeout(timer); onStart?.(); }
      };
      item.onerror = event => {
        if (item !== current) return;
        fail(messages[event.error] || 'Speech failed. Select another voice and try again.');
      };
      item.onend = () => {
        if (item !== current) return;
        clearTimeout(timer);
        current = null;
        if (++part === parts.length) {
          block++;
          if (!findBlock()) return stop();
        }
        speak();
      };
      timer = setTimeout(() => {
        if (item === current) fail('Speech did not start. Try another voice or browser.');
      }, 15000);
      change('playing');
      if (item === current) synth.speak(item);
    } catch {
      fail('Speech could not start. Check your device voices and try again.');
    }
  }

  function play(sectionIndex = 0, blockIndex = 0) {
    if (disposed) return;
    if (!available) return fail('This browser does not support read aloud.');
    cancel();
    section = Number.isInteger(sectionIndex) && sectionIndex >= 0 ? sectionIndex : 0;
    block = Number.isInteger(blockIndex) && blockIndex >= 0 ? blockIndex : 0;
    refreshVoices();
    if (!findBlock()) return fail('No readable text from here. Try another section.');
    speak();
  }

  function restartIfPlaying() {
    if (state === 'playing') {
      cancel();
      speak();
    }
  }

  return {
    available,
    load(next) { stop(); sections = next || []; },
    play,
    stop,
    // Some mobile engines implement native pause as cancel. Replay just the current phrase.
    pause() { if (state === 'playing') { cancel(); change('paused'); } },
    resume() { if (state === 'paused') { refreshVoices(); speak(); } },
    setRate(value) {
      const next = Number(value);
      if (!Number.isFinite(next) || next <= 0 || next === rate) return;
      rate = Math.max(0.1, Math.min(10, next));
      restartIfPlaying();
    },
    setVoice(uri) {
      if (!voices.length && uri) refreshVoices();
      const chosen = voices.find(v => v.voiceURI === uri);
      voiceURI = uri || '';
      // Only a specific, explicitly selected remote voice can receive text.
      remoteAllowed = Boolean(voiceURI && chosen && !chosen.localService);
      restartIfPlaying();
    },
    destroy() {
      disposed = true;
      stop();
      synth?.removeEventListener?.('voiceschanged', refreshVoices);
      sections = [];
      parts = [];
    },
  };
}
