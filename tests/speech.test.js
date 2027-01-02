// Created 2026-12-26. A deterministic speech engine exercises browser callback ordering.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpeech } from '../src/speech.js';

const remote = { voiceURI: 'cloud', default: true, lang: 'en-US', localService: false };
const local = { voiceURI: 'system', lang: 'en-GB', localService: true };
const sections = (...pages) => pages.map(p => ({ blocks: p.map(text => ({ text, type: 'p' })) }));

function fixture(t, voices = [remote, local]) {
  const spoken = [], states = [], positions = [], errors = [], lists = [];
  const synth = new EventTarget();
  synth.getVoices = () => voices;
  synth.speak = u => { spoken.push(u); u.onstart?.(); };
  synth.cancel = () => spoken.at(-1)?.onerror?.({error: 'canceled'});
  globalThis.speechSynthesis = synth;
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  const api = createSpeech({
    onPosition: (...p) => positions.push(p),
    onVoices: v => lists.push(v),
    onError: e => errors.push(e),
    onChange: s => states.push(s),
  });
  t.after(() => {
    api.destroy();
    delete globalThis.speechSynthesis;
    delete globalThis.SpeechSynthesisUtterance;
  });
  return { api, synth, spoken, states, positions, errors, lists };
}

test('read from selection, skip blank pages and finish cleanly', t => {
  const { api, spoken, states, positions, errors } = fixture(t);
  api.load(sections(['skip me', 'Chapter 1'], [], ['  ', 'Chapter 3']));
  api.play(0, 1);
  spoken[0].onend();
  spoken[1].onend();
  assert.deepEqual(spoken.map(u => u.text), ['Chapter 1', 'Chapter 3']);
  assert.deepEqual(positions, [[0,1], [2,1]]);
  assert.deepEqual(states, ['playing', 'idle']);
  assert.deepEqual(errors, []);
});

test('long paragraphs preserve content including Unicode pairs across speech chunks', t => {
  const { api, spoken, positions } = fixture(t);
  const text = 'prefix. ' + 'a'.repeat(149) + '𝛽'.repeat(130) + ' end.';
  api.load(sections([text]));
  api.play();
  for (const item of spoken) {
    assert.ok(item.text.length <= 150);
    assert.ok(item.text.isWellFormed());
    item.onend();
  }
  assert.equal(spoken.map(u => u.text).join('').replaceAll(' ', ''), text.replaceAll(' ', ''));
  assert.deepEqual(positions, [[0,0]]);
});

test('pause, change speed, resume and switch books ignore late cancellation callbacks', t => {
  const { api, spoken, states, errors } = fixture(t);
  api.load(sections(['First', 'Second']));
  api.play();
  api.pause();
  spoken[0].onend();
  api.setRate(1.25);
  assert.equal(spoken.length, 1);
  api.resume();
  assert.equal(spoken[1].rate, 1.25);
  assert.equal(spoken[1].text, 'First');
  api.load(sections(['Different book']));
  api.play();
  spoken[1].onend();
  spoken[1].onerror({error: 'interrupted'});
  assert.equal(spoken.length, 3);
  assert.equal(spoken.at(-1).text, 'Different book');
  assert.deepEqual(states, ['playing', 'paused', 'playing', 'idle', 'playing']);
  assert.deepEqual(errors, []);
});

test('English local preference and explicit remote selection, with no fallback to cloud', t => {
  const { api, spoken, synth, errors } = fixture(t, [remote, {...local, lang:'fr'}, local]);
  api.load(sections(['private text']));
  api.play();
  assert.equal(spoken[0].voice, local);
  api.setVoice('cloud');
  assert.equal(spoken[1].voice, remote);
  api.stop();
  synth.getVoices = () => [remote];
  synth.dispatchEvent(new Event('voiceschanged'));
  api.setVoice('');
  api.play();
  assert.equal(spoken.length, 2);
  assert.match(errors.at(-1), /local voice/);
});

test('voice changes appear asynchronously, failure returns to idle and destruction detaches callbacks', async t => {
  const { api, lists, synth, spoken, states, errors } = fixture(t, []);
  await Promise.resolve();
  assert.deepEqual(lists, [[]]);
  synth.getVoices = () => [local];
  synth.dispatchEvent(new Event('voiceschanged'));
  assert.deepEqual(lists.at(-1), [local]);
  api.load(sections(['Sentence']));
  api.play();
  spoken[0].onerror({error:'network'});
  assert.match(errors[0], /connection/);
  assert.equal(states.at(-1), 'idle');
  api.destroy();
  synth.dispatchEvent(new Event('voiceschanged'));
  api.play();
  assert.equal(lists.length, 3);
  assert.equal(spoken.length, 1);
});

test('browsers without speech support report a readable error', () => {
  const errors = [];
  const api = createSpeech({onError: message => errors.push(message)});
  assert.equal(api.available, false);
  api.play();
  assert.match(errors[0], /does not support/);
  api.destroy();
});

test('never send the next paragraph to a remote replacement with the same voice ID', t => {
  const { api, synth, spoken, errors } = fixture(t);
  api.load(sections(['First', 'Second']));
  api.setVoice(local.voiceURI);
  api.play();
  synth.getVoices = () => [{ ...local, localService: false }];
  synth.dispatchEvent(new Event('voiceschanged'));
  spoken[0].onend();
  assert.equal(spoken.length, 1);
  assert.match(errors[0], /unavailable/);
});

test('empty pages and a failed speech engine keep the reader usable', t => {
  const { api, synth, errors, states, spoken } = fixture(t);
  api.load(sections([], ['   ']));
  api.play();
  assert.match(errors[0], /No readable text/);
  api.load([{blocks:[{type:'code', text:'const value = 1;'}]}]);
  synth.speak = () => { throw Error('audio unavailable'); };
  api.play();
  assert.match(errors[1], /could not start/);
  assert.equal(states.at(-1), 'idle');
  synth.speak = u => spoken.push(u);
  api.play();
  assert.equal(spoken[0].text, 'Code example. See the text.');
  api.stop();
});

test('refresh voice inventory on trusted play even when browser silently updates an initially nonempty list', async t => {
  const { api, synth, spoken, errors } = fixture(t, [remote]);
  await Promise.resolve();
  // Some browser speech engines populate device voices without a voiceschanged event.
  synth.getVoices = () => [remote, local];
  api.load(sections(['Private text']));
  api.play();
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].voice, local);
  assert.deepEqual(errors, []);
});
