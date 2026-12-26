// Created 2026-12-26. Simulated speech checks the real reader UI, not device audio output.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium, firefox } from 'playwright'
import { samples } from '../src/samples.js'

const url = process.env.LIBRARY_URL || 'http://localhost:4173'

function installSpeech(supported) {
  const voices = [
    { name: 'Cloud English', voiceURI: 'remote', lang: 'en-US', localService: false, default: true },
    { name: 'Device English', voiceURI: 'local', lang: 'en-US', localService: true, default: false },
  ]
  const log = window.speechTest = { spoken: [], stopped: 0, current: null }
  const synth = new EventTarget()
  synth.getVoices = () => voices
  synth.speak = item => {
    log.current = item
    log.spoken.push({ text: item.text, voice: item.voice?.voiceURI, rate: item.rate })
    item.onstart?.()
  }
  synth.cancel = () => {
    if (!log.current) return
    const old = log.current
    log.current = null
    log.stopped++
    old.onerror?.({ error: 'canceled' })
    setTimeout(() => old.onend?.(), 0)
  }
  class Utterance {
    constructor(text) { this.text = text }
  }
  Object.defineProperty(window, 'speechSynthesis', { value: supported ? synth : undefined })
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: supported ? Utterance : undefined })
}

async function openSample(t, engine, supported) {
  const browser = await engine.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  t.after(() => assert.deepEqual(errors, [], 'Uncaught reader errors'))
  await page.addInitScript(installSpeech, supported)
  await page.goto(url)
  const title = page.locator('.book .title').first()
  assert.equal(await title.textContent(), samples[0].title)
  await title.click()
  await page.locator('#reader').waitFor()
  await page.locator('#page').filter({ hasText: 'The first star' }).waitFor()
  return page
}

for (const engine of [chromium, firefox]) {
  test(engine.name() + ' reader remains usable without browser speech', async t => {
    const page = await openSample(t, engine, false)
    const play = page.locator('#play')
    if (await play.isEnabled()) {
      await play.click()
      await page.locator('#toast').filter({ hasText: /support|unavailable|voice/i }).waitFor()
    } else {
      assert.equal(await play.isDisabled(), true)
    }
    await page.locator('#next').click()
    await page.locator('#page').filter({ hasText: 'High overhead' }).waitFor()
    assert.deepEqual(await page.evaluate(() => window.speechTest.spoken), [])
  })

  test(engine.name() + ' speech controls, chapter continuation and cloud voice consent', async t => {
    const page = await openSample(t, engine, true)
    const $ = selector => page.locator(selector)
    const play = $('#play')
    const spoken = () => page.evaluate(() => window.speechTest.spoken)
    const closeDialog = async () => {
      if (await $('#dialog[open]').isVisible()) await $('#close').click()
    }
    assert.match(await play.textContent(), /Read aloud/i)
    await play.click()
    assert.match(await play.textContent(), /Pause/i)
    const [first] = await spoken()
    assert.equal(first.voice, 'local')
    assert.match(first.text, /^The first star/)
    await play.click()
    assert.match(await play.textContent(), /Resume/i)
    assert.equal(await page.evaluate(() => window.speechTest.current === null), true)
    await $('#voice').click()
    const rate = await $('#rate option').evaluateAll(options => options.find(o => Number(o.value) > 1).value)
    await $('#rate').selectOption(rate)
    await closeDialog()
    assert.deepEqual(await spoken(), [first], 'Changing the rate while paused should remain silent')
    await play.click()
    assert.match(await play.textContent(), /Pause/i)
    assert.deepEqual((await spoken()).at(-1), { ...first, rate: Number(rate) })

    // Advance using the browser's end callbacks. Check every word through the chapter boundary.
    const chapter = samples[0].md.split(/^## .+$/m)[1].trim().replace(/\s+/g, ' ')
    await page.evaluate(() => {
      const log = window.speechTest
      for (let i = 0; i < 60 && log.current && !log.current.text.startsWith('High overhead'); i++) {
        const old = log.current
        log.current = null
        old.onend()
      }
    })
    await $('#page').filter({ hasText: 'High overhead' }).waitFor()
    const utterances = await spoken()
    assert.match(utterances.at(-1).text, /^High overhead/)
    assert.equal(utterances.slice(1, -1).map(item => item.text).join(' '), chapter)
    assert.ok(utterances.every(item => item.text.length <= 150 && item.voice === 'local'))
    t.diagnostic('Read all words in chapter one, resumed at the changed speed and advanced to chapter two')

    await $('#voice').click()
    await $('#voices').selectOption('remote')
    await $('#allow').waitFor()
    assert.ok((await spoken()).every(item => item.voice === 'local'), 'No cloud speech before approval')
    await $('#allow').click()
    await closeDialog()
    if (!/Pause/i.test(await play.textContent())) await play.click()
    assert.equal((await spoken()).at(-1).voice, 'remote')
    const previous = await page.evaluate(() => window.speechTest.stopped)
    const history = await spoken()
    await $('#back').click()
    await $('#search').waitFor()
    assert.equal(await page.evaluate(() => window.speechTest.stopped), previous + 1)
    assert.equal(await page.evaluate(() => window.speechTest.current === null), true)
    assert.deepEqual(await spoken(), history, 'Late callbacks must not start another phrase after leaving')
    t.diagnostic('Required explicit remote voice approval and stopped speech on return to the library')
  })
}
