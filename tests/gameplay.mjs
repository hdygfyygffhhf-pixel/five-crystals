// Integration tests drive real input into Phaser with a deterministic frame clock.
// No mutation of HP, inventory, positions, timers, or quest state.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { existsSync } from 'node:fs'

const server = await createServer({ server: { host: '127.0.0.1', port: 4185 }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
const errors = []
async function open(width = 1280, height = 720, touch = false) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch })
  page.on('pageerror', (e) => errors.push(e))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('#loading', { state: 'hidden' })
  await page.evaluate(async () => {
    await document.fonts.ready
    const game = window.forestGame
    game.loop.sleep()
    window.s = game.scene.scenes[0]
    let now = performance.now()
    window.step = (frames) => {
      // Tick at 30 fps, including the Phaser renderer.
      for (let i = 0; i < frames; i++) game.step((now += 1000 / 30), 1000 / 30)
    }
    window.state = () => ({
      phase: s.phase,
      x: s.hero.x,
      y: s.hero.y,
      hp: s.hp,
      mp: s.mana,
      stats: s.stats,
      panel: s.ui.panel,
      record: s.profile,
      used: s.effects.counts,
      missed: s.effects.dropped,
      textureCount: s.textures.getTextureKeys().length,
      foes: s.monsters.map((m) => ({ hp: m.hp, x: m.x, y: m.y, attack: m.attack })),
      items: s.drops.map((d) => ({ item: d.item, x: d.x, y: d.y })),
    })
  })
  const run = (n = 1) =>
    page.evaluate((n) => {
      step(n)
      return state()
    }, n)
  const press = async (k, n = 1) => {
    await page.keyboard.press(k)
    return run(n)
  }
  const snap = async (name) => {
    if (process.env.CAPTURES)
      await page.screenshot({ path: process.env.CAPTURES + '/' + name + '.jpg', quality: 92 })
  }
  const walk = async (x, y, frames) => {
    await page.mouse.click(x * 2, (y - 15) * 2)
    return run(frames)
  }
  const reset = async () => {
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByText('Restart stage').click()
    await page.getByText('Restart stage').click()
    return run()
  }
  return { page, run, press, snap, walk, reset }
}

try {
  const { page, run, press, snap, walk, reset } = await open()
  const start = await run(6)
  await snap('intro')
  const wind = await press('j', 4)
  assert.equal(wind.foes[0].hp, 78)
  assert.equal((await run(2)).foes[0].hp, 34)
  await snap('contact')
  const buffered = await press('1', 11)
  assert.ok(buffered.mp < start.mp, 'queued cast should consume MP')
  const blast = await run(7)
  assert.equal(blast.foes[0].hp, 0)
  assert.ok(blast.used.fire && blast.used.blast && blast.used.poof)
  await snap('explosion')
  await run(20)
  const frost = await press('2', 17)
  assert.ok(frost.used.ice)
  await snap('nova')
  const before = await run(8)
  const after = await press('4', 11)
  assert.ok(after.used.vanish && after.used.appear)
  assert.ok(Math.hypot(before.x - after.x, before.y - after.y) > 55)
  await snap('teleport')
  const pause = await press('Escape')
  assert.equal((await run(14)).mp, pause.mp)
  await press('Escape')
  for (const k of ['i', 'k', 'm', 'h']) {
    assert.ok((await press(k)).panel)
    await press('Escape')
  }
  console.log('Impact timing, buffered fireball, blast, frost, blink and menu pause passed')
  const restarted = await reset()
  assert.equal(restarted.textureCount, start.textureCount)
  const damaged = await walk(283, 203, 105)
  assert.ok(damaged.hp < start.hp)
  const healed = await press('3', 10)
  assert.ok(healed.hp > damaged.hp)
  await snap('heal')
  assert.equal((await press('r', 2)).stats.blue, 2)
  await run(10)
  await page.keyboard.down('d')
  const dodge = await press('Space', 8)
  await page.keyboard.up('d')
  assert.ok(dodge.x > healed.x + 40)
  await reset()
  await page.keyboard.down('j')
  const first = await run(108)
  await page.keyboard.up('j')
  assert.ok(first.used.spin && first.used.crit)
  assert.equal(first.stats.kills, 2)
  await run(12)
  const opened = await walk(209, 251, 49)
  assert.equal(opened.stats.red, 6)
  await walk(133, 210, 44)
  await walk(331, 130, 71)
  const collected = await walk(354, 273, 54)
  assert.equal(collected.stats.shards, 3)
  await page.keyboard.down('j')
  let boss = await run(5)
  for (let i = 0; i < 28 && boss.phase === 'forest'; i++) boss = await run(6)
  await page.keyboard.up('j')
  assert.equal(boss.phase, 'boss')
  console.log('Combo, chest, shard collection, minion deaths and boss spawn passed')
  await run(55)
  await snap('warning')
  const roots = await run(21)
  await snap('eruption')
  assert.ok(roots.used.roots)
  const bolt = await run(74)
  await snap('storm')
  assert.ok(bolt.used.bolt)
  assert.ok(bolt.hp < boss.hp)
  await press('q', 1)
  assert.equal((await run(1)).stats.red, 5)
  await press('1', 18)
  await press('2', 21)
  await page.keyboard.down('j')
  let clear = await run(9)
  for (let i = 0; i < 40 && clear.phase === 'boss'; i++) clear = await run(9)
  await page.keyboard.up('j')
  assert.ok(clear.used.dissolve, JSON.stringify(clear))
  await run(16)
  await snap('dissolve')
  clear = await run(60)
  const heart = clear.items.find((i) => i.item === 'heart')
  if (heart) await walk(heart.x, heart.y, 75)
  clear = await run(40)
  assert.equal(clear.panel, 'Stage Clear')
  assert.equal(clear.record.clears, 1)
  assert.equal(clear.record.level, 13)
  assert.equal(clear.missed, 0)
  await snap('victory')
  assert.equal(clear.textureCount, start.textureCount)
  await page.getByText('Play again').click()
  assert.equal((await run(4)).phase, 'forest')
  await page.reload()
  await page.waitForSelector('#loading', { state: 'hidden' })
  assert.equal(await page.locator('#level').textContent(), 'Lv. 13')
  console.log('Both boss attacks, potion, boss defeat, reward, pool reuse, replay and persistence passed')
  await page.close()

  const mobile = await open(844, 390, true)
  const ms = await mobile.run(4)
  const tap = async (name) => mobile.page.getByRole('button', { name, exact: true }).tap()
  await tap('Fireball')
  assert.ok((await mobile.run(13)).used.blast)
  await mobile.run(12)
  const stick = await mobile.page.locator('#stick').boundingBox()
  const cdp = await mobile.page.context().newCDPSession(mobile.page)
  const point = { x: stick.x + stick.width * 0.88, y: stick.y + stick.height * 0.5, id: 0 }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  const moving = await mobile.run(9)
  assert.ok(moving.x > ms.x + 20)
  const slot = await mobile.page.locator('.slot7').boundingBox()
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [point, { x: slot.x + slot.width / 2, y: slot.y + slot.height / 2, id: 1 }],
  })
  const rolled = await mobile.run(8)
  assert.ok(rolled.x > moving.x + 40)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await mobile.run(3)
  await tap('Frost Nova')
  assert.ok((await mobile.run(18)).used.ice)
  await mobile.snap('phone')
  await mobile.page.setViewportSize({ width: 390, height: 844 })
  await mobile.run(4)
  await tap('Blink')
  assert.ok((await mobile.run(10)).used.appear)
  assert.equal((await mobile.run()).missed, 0)
  assert.deepEqual(errors, [])
  console.log(
    'Landscape and portrait touch inputs, simultaneous joystick and roll, no page exceptions passed',
  )
} finally {
  await browser.close()
  await server.close()
}
