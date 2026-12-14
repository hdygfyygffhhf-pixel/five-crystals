import Phaser from 'phaser'
import { createFrame, clearFrame, createFx, composite, type Instance } from 'pixelfx'
import * as slash from 'pixelfx/fx/melee/sword-slash'
import * as spin from 'pixelfx/fx/melee/spin-slash'
import * as spark from 'pixelfx/fx/impacts/hit-spark'
import * as crit from 'pixelfx/fx/impacts/crit-hit'
import * as fire from 'pixelfx/fx/fire/fireball'
import * as blast from 'pixelfx/fx/explosions/small-explosion'
import * as ice from 'pixelfx/fx/ice/frost-nova'
import * as heal from 'pixelfx/fx/holy/heal-aoe'
import * as vanish from 'pixelfx/fx/arcane/blink-out'
import * as appear from 'pixelfx/fx/arcane/blink-in'
import * as roots from 'pixelfx/fx/nature/earth-spike'
import * as bolt from 'pixelfx/fx/lightning/lightning-strike'
import * as poof from 'pixelfx/fx/spawn/poof'
import * as dissolve from 'pixelfx/fx/spawn/disintegrate'
import * as coin from 'pixelfx/fx/pickups/coin-spin'
import * as shard from 'pixelfx/fx/pickups/crystal-shard'
import * as take from 'pixelfx/fx/pickups/collect-burst'
import * as petals from 'pixelfx/fx/weather/cherry-blossoms'
import * as waterfall from 'pixelfx/fx/water/waterfall'
import * as butterfly from 'pixelfx/fx/critters/butterfly'

export const library = {
  slash,
  spin,
  spark,
  crit,
  fire,
  blast,
  ice,
  heal,
  vanish,
  appear,
  roots,
  bolt,
  poof,
  dissolve,
  coin,
  shard,
  take,
  petals,
  waterfall,
  butterfly,
}
export type Effect = keyof typeof library
export const cues = {
  slash: slash.act.hits[0],
  spin: spin.act.hits[0],
  ice: ice.act.hits[0],
  arrive: appear.act.hits[0].t,
  // Module-local key times from 5294518. One clock drives both drawing and damage.
  eruption: 0.34,
  lightning: 0.76,
  spread: 0.62,
  heal: 0.3,
}
export const violet = ['#180630', '#46126e', '#6425c4', '#963bf4', '#c872ff', '#eda6ff', '#fff2fe', '#ffffff']
export const gold = ['#532014', '#ab5010', '#f7a421', '#ffeb67', '#ffffcf', '#ffffff']
export const jade = ['#032839', '#11674b', '#18bd6d', '#47eb9c', '#adffd3', '#ffffff']
export type Point = { x: number; y: number }
type Options = {
  scale?: number
  rotation?: number
  mirror?: boolean
  rate?: number
  alpha?: number
  layer?: 'both' | 'front' | 'split'
  depth?: number
  ambient?: boolean
  follow?: Point
  params?: Record<string, unknown>
}

// Snapshot an actual atlas frame at the effect resolution, once per distinct pose.
// PixelFX's on-body effects then outline, squeeze and scatter the game's own pixels.
export function silhouette(scene: Phaser.Scene, key: string, index: number, size: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const frame = scene.textures.getFrame(key, index)
  ctx.drawImage(
    frame.source.image as HTMLImageElement,
    frame.cutX,
    frame.cutY,
    frame.cutWidth,
    frame.cutHeight,
    0,
    0,
    size,
    size,
  )
  const pixels = new Uint32Array(ctx.getImageData(0, 0, size, size).data.buffer)
  const data = new Uint8Array(pixels.length)
  for (let i = 0; i < data.length; i++) data[i] = pixels[i] >>> 24 > 125 ? 1 : 0
  return {
    w: size,
    h: size,
    x: -Math.floor(size / 2),
    y: -Math.round((size * 139) / 144),
    pixels,
    mask: { w: size, h: size, data },
  }
}

class Surface {
  readonly texture: Phaser.Textures.CanvasTexture
  readonly image: Phaser.GameObjects.Image
  constructor(
    private scene: Phaser.Scene,
    key: string,
    w: number,
    h: number,
  ) {
    this.texture = scene.textures.createCanvas(key, w, h)!
    this.image = scene.add.image(0, 0, key).setVisible(false)
  }
  write(buffer: ImageData) {
    this.texture.context.putImageData(buffer, 0, 0)
    if (this.scene.game.renderer.type === Phaser.WEBGL) this.texture.refresh()
    this.image.setVisible(true)
  }
  destroy() {
    this.image.destroy()
    this.scene.textures.remove(this.texture.key)
  }
}

// Each slot owns its Phaser surfaces, reusable color/light arrays and RGBA staging area.
// A simulated PixelFX instance has private particle state and no reset method. Only
// that part is constructed afresh. No frame, texture or display object per emission.
class Slot {
  readonly frame
  readonly buffer
  readonly front
  readonly back?: Surface
  fx?: Instance
  name!: Effect
  config!: Options
  x = 0
  y = 0
  next = 0
  age = 0
  constructor(
    scene: Phaser.Scene,
    id: string,
    readonly w: number,
    readonly h: number,
    split: boolean,
  ) {
    this.frame = createFrame(w, h)
    this.buffer = new ImageData(w, h)
    this.front = new Surface(scene, id, w, h)
    if (split) this.back = new Surface(scene, id + '-back', w, h)
  }
  play(name: Effect, x: number, y: number, config: Options) {
    const mod = library[name]
    const [width, height] = mod.meta.size
    const ox = mod.meta.origin[0] + Math.floor((this.w - width) / 2)
    const oy = mod.meta.origin[1] + Math.floor((this.h - height) / 2)
    this.fx = createFx(mod, { ...config.params, x: ox, y: oy })
    this.config = config
    this.x = x
    this.y = y
    this.name = name
    this.age = this.next = 0
    const scale = config.scale ?? 1
    for (const side of [this.front, this.back]) {
      if (!side) continue
      side.image
        .setOrigin((config.mirror ? this.w - ox : ox) / this.w, oy / this.h)
        .setFlipX(!!config.mirror)
        .setRotation(config.rotation ?? 0)
        .setScale(scale)
        .setAlpha(config.alpha ?? 1)
        .setDepth(side === this.back ? 1 : (config.depth ?? 500))
    }
    return this
  }
  advance(dt: number) {
    if (!this.fx) return
    this.age += dt
    this.fx.update(dt * (this.config.rate ?? 1))
    if (this.fx.done()) this.release()
  }
  render(low: boolean, view: Phaser.Geom.Rectangle) {
    if (!this.fx) return
    const { x, y } = this.config.follow ?? this,
      s = this.config.scale ?? 1
    const off =
      x + this.w * s < view.left ||
      x - this.w * s > view.right ||
      y + this.h * s < view.top ||
      y - this.h * s > view.bottom
    if (off) {
      this.front.image.setVisible(false)
      this.back?.image.setVisible(false)
      this.next = 0
      return
    }
    this.front.image.setPosition(x, y)
    this.back?.image.setPosition(x, y)
    if (this.age + 1e-6 < this.next) return
    // Render at authored cadence on mobile. Positions still track on every tick.
    const tail = !library[this.name].meta.loop && this.age > 0.33
    const fps = this.config.ambient ? (low ? 18 : 30) : low || tail ? 30 : 60
    this.next = Math.max(this.next + 1 / fps, this.age + 0.1 / fps)
    if (this.config.layer === 'split' && this.back) this.draw(this.back, 'back')
    this.draw(this.front, this.config.layer === 'both' || !this.config.layer ? undefined : 'front')
  }
  private draw(surface: Surface, layer?: 'front' | 'back') {
    clearFrame(this.frame)
    this.fx!.draw(this.frame, layer)
    composite(this.frame, this.buffer.data)
    surface.write(this.buffer)
  }
  release() {
    this.fx = undefined
    this.front.image.setVisible(false)
    this.back?.image.setVisible(false)
  }
}
export type Handle = Slot

export class PixelEffects {
  private slots: Slot[] = []
  readonly counts: Partial<Record<Effect, number>> = {}
  dropped = 0
  low = matchMedia('(pointer: coarse)').matches
  constructor(scene: Phaser.Scene) {
    const pool = (n: number, w: number, h: number, split = false) => {
      for (let i = 0; i < n; i++) this.slots.push(new Slot(scene, 'fx-' + this.slots.length, w, h, split))
    }
    pool(11, 64, 80) // persistent loot
    pool(11, 152, 116) // impacts, weapon swings, pickups
    pool(3, 152, 116, true) // blink
    pool(4, 224, 152) // critical hits, disintegrations
    pool(2, 320, 184) // weather
    pool(5, 304, 264, true) // area spells
    pool(3, 304, 264)
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const slot of this.slots) {
        slot.front.destroy()
        slot.back?.destroy()
      }
      this.slots.length = 0
    })
  }
  play(name: Effect, x: number, y: number, opts: Options = {}) {
    const [w, h] = library[name].meta.size
    const fits = (slot: Slot) => slot.w >= w && slot.h >= h && (opts.layer !== 'split' || !!slot.back)
    // Prefer the smallest free slot without taking a two-layer slot for a minor hit.
    let slot =
      this.slots.find((s) => !s.fx && fits(s) && !!s.back === (opts.layer === 'split')) ??
      this.slots.find((s) => !s.fx && fits(s))
    if (!slot) {
      // Never evict persistent loot or another object's active handle.
      this.dropped++
      return
    }
    this.counts[name] = (this.counts[name] ?? 0) + 1
    return slot.play(name, x, y, opts)
  }
  update(dt: number) {
    for (const slot of this.slots) slot.advance(dt)
  }
  render(view: Phaser.Geom.Rectangle) {
    for (const slot of this.slots) slot.render(this.low, view)
  }
  clear() {
    for (const slot of this.slots) slot.release()
  }
}
