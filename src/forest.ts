import groveUrl from './art/grove.webp'
import kaiUrl from './art/kai.png'
import enemyUrl from './art/enemies.png'
import Phaser from 'phaser'
import {
  PixelEffects,
  library,
  cues,
  gold,
  violet,
  jade,
  silhouette,
  type Handle,
  type Point,
} from './effects'
import { Controls } from './input'
import { Hud } from './hud'
import { Chimes } from './audio'
import {
  skills,
  monsters,
  chest,
  clamp,
  dist,
  direction,
  ground,
  insideArc,
  load,
  save,
  type Species,
} from './rules'

const KAI_SIZE = 54,
  BLINK_SPEED = 2.8,
  NOVA_SPEED = 1.45
type Action = { id: number; time: number; dir: Point; spin: boolean; origin: Point; to: Point }
type Shot = Point & { velocity: Point; range: number; fx?: Handle }
type Body = Phaser.GameObjects.Image
export type Foe = Point & {
  hp: number
  kind: Species
  type: (typeof monsters)[Species]
  sprite: Body
  tag: HTMLElement
  bar: HTMLElement
  origin: Point
  awake: boolean
  target: Point
  wait: number
  attack: number
  pattern: number
  ice: number
  hurt: number
  death: number
  walking: boolean
  flipped: boolean
  bolt: boolean
}
type Drop = Point & { item: 'shard' | 'coin' | 'heart'; fx?: Handle; delay: number }
type Pop = { text: Phaser.GameObjects.Text; life: number; x: number; y: number }

export class Forest extends Phaser.Scene {
  profile = load()
  audioFX = new Chimes()
  effects!: PixelEffects
  ui!: Hud
  controls!: Controls
  hero = { x: 280, y: 203 }
  face = { x: 1, y: 0 }
  player!: Body
  box!: Body
  opened = -1
  actors!: Record<string, ReturnType<typeof silhouette>>
  monsters: Foe[] = []
  drops: Drop[] = []
  boss?: Foe
  stats = { kills: 0, shards: 0, gold: 0, xp: 0, red: 5, blue: 3 }
  hp = 496
  mana = 128
  get maxHP() {
    return 496 + (this.profile.level - 12) * 16
  }
  get maxMP() {
    return 128 + (this.profile.level - 12) * 4
  }
  cooldown = skills.map(() => 0)
  started = false
  phase: 'forest' | 'boss' | 'reward' | 'won' | 'lost' = 'forest'
  private phaseTime = 0
  private combo = 0
  private comboLeft = 0
  private action?: Action
  private shot?: Shot
  private nova?: { time: number; origin: Point; hit: Set<Foe> }
  private hitStop = 0
  private hurt = 0
  private clock = 0
  private accumulator = 0
  private terrain!: Phaser.GameObjects.Graphics
  private glow!: Phaser.GameObjects.Graphics
  private pops: Pop[] = []
  private facingLeft = false
  private view = new Phaser.Geom.Rectangle(0, 0, 640, 360)
  private get end() {
    return this.phase === 'won' || this.phase === 'lost'
  }
  constructor() {
    super('forest')
  }
  preload() {
    this.load.image('grove', groveUrl)
    for (const key of ['kai', 'enemies'])
      this.load.spritesheet(key, key === 'kai' ? kaiUrl : enemyUrl, { frameWidth: 144, frameHeight: 144 })
    this.load.on('progress', (x: number) => {
      document.querySelector('progress')!.value = x
    })
  }
  create() {
    this.cameras.main.setZoom(2).centerOn(320, 180)
    this.add.image(320, 180, 'grove').setDisplaySize(640, 360).setDepth(-3)
    this.terrain = this.add.graphics().setDepth(-1)
    this.glow = this.add.graphics().setDepth(490)
    this.effects = new PixelEffects(this)
    this.actors = {
      hero: silhouette(this, 'kai', 0, KAI_SIZE),
      treant: silhouette(this, 'enemies', 8, 68),
    }
    this.player = this.add.image(0, 0, 'kai').setOrigin(0.5, 139 / 144)
    this.box = this.add
      .image(chest.x, chest.y, 'enemies', 12)
      .setOrigin(0.5, 139 / 144)
      .setDisplaySize(50, 50)
      .setDepth(chest.y)
    for (let i = 0; i < 16; i++) {
      const text = this.add
        .text(0, 0, '', {
          fontFamily: 'Nunito, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          stroke: '#1c1018',
          strokeThickness: 3,
          resolution: 2,
        })
        .setDepth(600)
        .setVisible(false)
        .setOrigin(0.5, 1)
      this.pops.push({ text, x: 0, y: 0, life: 0 })
    }
    this.ui = new Hud(this)
    this.controls = new Controls(this)
    this.events.once('shutdown', () => {
      this.controls.destroy()
      this.ui.destroy()
    })
    this.resetRun()
    document.getElementById('loading')!.hidden = true
  }
  resetRun() {
    this.effects.clear()
    for (const m of this.monsters) {
      m.sprite.destroy()
      m.tag.remove()
    }
    this.monsters = []
    this.boss = undefined
    this.drops = []
    this.shot = this.nova = this.action = undefined
    for (const p of this.pops) {
      p.life = 0
      p.text.setVisible(false)
    }
    this.accumulator =
      this.clock =
      this.hurt =
      this.combo =
      this.comboLeft =
      this.hitStop =
      this.phaseTime =
        0
    this.cooldown.fill(0)
    this.hero.x = 280
    this.hero.y = 203
    this.face = { x: 1, y: 0 }
    this.facingLeft = false
    this.stats = { kills: 0, shards: 0, gold: 0, xp: 0, red: 5, blue: 3 }
    this.hp = this.maxHP
    this.mana = this.maxMP
    this.started = false
    this.phase = 'forest'
    this.opened = -1
    this.audioFX.enabled = this.profile.sound
    this.effects.low = this.profile.economy || matchMedia('(pointer:coarse)').matches
    this.box.setFrame(12)
    this.controls.reset()
    this.ui.open('')
    this.ui.clearNotice()
    this.effects.play('petals', 176, 163, {
      ambient: true,
      layer: 'front',
      alpha: 0.84,
      depth: 0,
      rate: 0.78,
    })
    this.effects.play('waterfall', 34, 203, {
      ambient: true,
      layer: 'front',
      scale: 0.66,
      depth: 0,
      params: { height: 40, width: 14, ledge: false },
    })
    this.effects.play('butterfly', 508, 248, { ambient: true, scale: 0.55, depth: 2 })
    this.spawn('Slime', 344, 198)
    this.spawn('Goblin', 427, 152)
    this.spawn('Goblin', 193, 151)
    this.spawn('Slime', 444, 248)
    this.drop('shard', 133, 210)
    this.drop('shard', 331, 130)
    this.drop('shard', 354, 273)
    this.renderWorld(0)
  }
  private spawn(kind: Species, x: number, y: number) {
    const type = monsters[kind]
    const sprite = this.add
      .image(x, y, 'enemies', type.frame)
      .setOrigin(0.5, 139 / 144)
      .setDisplaySize(type.size, type.size)
    const { tag, bar } = this.ui.label(kind, type.level)
    const foe: Foe = {
      x,
      y,
      kind,
      type,
      hp: type.hp,
      sprite,
      tag,
      bar,
      origin: { x, y },
      target: { x, y },
      awake: false,
      walking: false,
      attack: -1,
      death: -1,
      wait: 0.55,
      pattern: 0,
      hurt: 0,
      ice: 0,
      flipped: x < this.hero.x,
      bolt: false,
    }
    this.monsters.push(foe)
    return foe
  }
  private drop(item: Drop['item'], x: number, y: number, delay = 0) {
    const coin = item === 'coin',
      heart = item === 'heart'
    const fx = this.effects.play(coin ? 'coin' : 'shard', x, y, {
      ambient: true,
      scale: coin ? 0.85 : heart ? 1.2 : 0.8,
      depth: y + 1,
      params: coin ? {} : { palette: heart ? jade : violet },
    })
    this.drops.push({ item, x, y, fx, delay })
  }
  findAt(point: Point) {
    if (this.opened < 0 && Math.abs(chest.x - point.x) < 26 && Math.abs(chest.y - point.y - 15) < 25)
      return { ...chest, kind: 'chest' as const }
    for (const m of this.monsters)
      if (
        m.hp > 0 &&
        Math.abs(m.x - point.x) < m.type.r + 6 &&
        Math.abs(m.y - point.y - m.type.h / 2) < m.type.h / 2 + 7
      )
        return m
    for (const d of this.drops) if (Math.hypot(d.x - point.x, d.y - point.y - 15) < 18) return d
  }
  interact() {
    if (this.opened >= 0 || this.end) return
    if (dist(chest, this.hero) > 40) {
      this.ui.notice('Move closer to the chest')
      return
    }
    this.started = true
    this.opened = 0
    this.audioFX.pickup(510)
  }
  private number(at: Point, value: string, color: string, dy = 39) {
    const p = this.pops.find((p) => p.life <= 0)
    if (!p) return
    const crowded = this.pops.some(
      (other) => other.life > 0.2 && Math.abs(other.x - at.x) < 20 && Math.abs(other.y - at.y + dy) < 22,
    )
    p.x = at.x + (crowded ? 20 : 0)
    p.y = at.y - dy
    p.life = 0.82
    p.text.setText(value).setColor(color).setVisible(true)
  }
  private nearest() {
    let closest: Foe | undefined,
      best = Infinity
    for (const m of this.monsters) {
      if (m.hp <= 0) continue
      const d = dist(m, this.hero)
      if (d < best) {
        closest = m
        best = d
      }
    }
    return closest
  }

  ready(id: number) {
    return this.cooldown[id] <= 0 && (!this.action || id === 5 || id === 6)
  }
  cast(id: number, target?: Point) {
    if (this.end || this.ui.panel || this.cooldown[id] > 0) return
    if (id >= 5 && id < 7) {
      const red = id === 5,
        key = red ? 'red' : 'blue'
      if (!this.stats[key]) return this.ui.notice('No potions left')
      if (red ? this.hp === this.maxHP : this.mana >= this.maxMP)
        return this.ui.notice(red ? 'HP already full' : 'MP already full')
      this.stats[key]--
      this.cooldown[id] = skills[id].cd
      if (red) this.restore(200)
      else {
        this.number(this.hero, '+' + Math.ceil(Math.min(75, this.maxMP - this.mana)) + ' MP', '#7eeaff')
        this.mana = Math.min(this.maxMP, this.mana + 75)
      }
      this.effects.play('take', this.hero.x, this.hero.y, {
        params: { palette: red ? jade : ['#0c2156', '#2e7acc', '#81f4ff', '#ffffff'] },
      })
      this.audioFX.pickup()
      return
    }
    if (this.action) return
    if (this.mana < skills[id].cost) return this.ui.notice('Not enough MP')
    const near = target ?? this.nearest(),
      input = this.controls.move
    const moving = Math.hypot(input.x, input.y) > 0.1
    let dir = this.face
    if (near && (id === 1 || (id === 0 && !moving && dist(this.hero, near) < 90)))
      dir = direction(this.hero, near)
    else if (moving) dir = direction({ x: 0, y: 0 }, input)
    if (Math.hypot(dir.x, dir.y) < 0.01) dir = this.face
    this.face = dir
    if (Math.abs(dir.x) > 0.08) this.facingLeft = dir.x < 0
    this.started = true
    this.controls.destination = undefined
    const { x, y } = this.hero
    this.cooldown[id] = skills[id].cd
    this.mana -= skills[id].cost
    if (id === 0) {
      this.combo = this.comboLeft > 0 ? (this.combo % 3) + 1 : 1
      this.comboLeft = 1
    }
    const to = ground({ x: x + dir.x * 100, y: y + dir.y * 100 })
    this.action = { id, time: 0, dir, spin: id === 0 && this.combo === 3, origin: { x, y }, to }
    if (id === 2) this.effects.play('ice', x, y, { layer: 'split', rate: NOVA_SPEED })
    if (id === 3) this.effects.play('heal', x, y, { layer: 'split', params: { reach: 65 }, rate: 1.35 })
    if (id === 4) {
      this.hurt = 0
      this.effects.play('vanish', x, y, {
        layer: 'split',
        rate: BLINK_SPEED,
        mirror: this.facingLeft,
        params: { actor: this.actors.hero },
      })
      this.audioFX.tone(550, 130, 0.21)
    }
    if (id === 7) this.audioFX.tone(195, 46, 0.2, 0.03, 'triangle')
    if (id === 1 || id === 2 || id === 3)
      this.audioFX.tone(245, 870, id === 1 ? 0.18 : 0.29, 0.036, 'triangle')
  }

  private stepAction(dt: number) {
    const a = this.action!
    const { id, dir, spin, origin, to } = a,
      h = this.hero
    const previous = a.time
    const t = (a.time += dt)
    const crossed = (v: number) => previous < v && t >= v
    let end = 0.39
    if (id === 0) {
      const cue = spin ? cues.spin : cues.slash
      const wind = spin ? 0.1 : 0.115
      const reach = wind + cue.t
      end = spin ? 0.5 : 0.37
      if (t < wind) {
        h.x += dir.x * dt * 66
        h.y += dir.y * dt * 66
        ground(h)
      }
      if (crossed(wind)) {
        const mirror = this.facingLeft
        const angle = Math.atan2(dir.y, mirror ? -dir.x : dir.x)
        // Rotate about Kai's hand instead of the ground origin.
        const tilt = spin ? 0 : angle
        this.effects.play(
          spin ? 'spin' : 'slash',
          h.x - 26 * Math.sin(tilt),
          h.y - 22 + 26 * Math.cos(tilt),
          {
            rotation: tilt,
            mirror,
            layer: spin ? 'split' : 'both',
            params: { radius: spin ? 54 : 45 },
          },
        )
        this.audioFX.tone(780, 80, 0.13, 0.035, 'triangle')
      }
      if (crossed(reach)) {
        let contact = false
        for (const m of this.monsters)
          if (m.hp > 0 && (spin ? dist(h, m) < 56 + m.type.r : insideArc(h, dir, m, m.type.r))) {
            this.harm(m, spin ? 73 : 44, spin)
            contact = true
          }
        if (contact) {
          this.hitStop = (cue.stop ?? 0.1) * 0.5
          this.shake(0.08, spin ? 0.005 : 0.002)
        }
      }
    } else if (id === 1 && crossed(0.17)) {
      const s: Shot = { x: h.x + dir.x * 18, y: h.y + dir.y * 18 - 20, velocity: dir, range: 360 }
      s.fx = this.effects.play('fire', s.x, s.y, {
        rotation: Math.atan2(dir.y, dir.x),
        follow: s,
        params: { radius: 7 },
      })
      this.shot = s
      this.audioFX.tone(360, 78, 0.3, 0.05, 'sawtooth')
    } else if (id === 2) {
      end = 0.54
      if (crossed(cues.ice.t / NOVA_SPEED)) {
        this.nova = { time: 0, origin, hit: new Set() }
        this.audioFX.pickup(1080)
        this.shake(0.12, 0.004)
      }
    } else if (id === 3) {
      end = 0.5
      if (crossed(cues.heal / 1.35)) {
        this.restore(170)
        this.audioFX.pickup(620)
      }
    } else if (id === 4) {
      const begin = 0.5 / BLINK_SPEED
      end = begin + cues.arrive / BLINK_SPEED + 0.1
      if (crossed(begin)) {
        Object.assign(h, to)
        this.effects.play('appear', h.x, h.y, {
          layer: 'split',
          rate: BLINK_SPEED,
          mirror: this.facingLeft,
          params: { actor: this.actors.hero },
        })
        this.audioFX.tone(230, 1020, 0.2)
      }
    } else if (id === 7) {
      end = 0.31
      h.x += dir.x * dt * 213
      h.y += dir.y * dt * 213
      ground(h)
    }
    if (t + 1e-8 >= end) this.action = undefined
  }
  private restore(amount: number) {
    const heal = Math.min(this.maxHP - this.hp, amount)
    this.number(this.hero, heal ? '+' + heal : 'Full HP', '#9fff90', 50)
    this.hp += heal
  }
  private stepMagic(dt: number) {
    const s = this.shot
    if (s) {
      const speed = 282 * dt
      s.x += speed * s.velocity.x
      s.y += speed * s.velocity.y
      s.range -= speed
      const near = this.monsters.find((m) => m.hp > 0 && Math.hypot(s.x - m.x, s.y + 20 - m.y) < m.type.r + 7)
      if (near || s.range <= 0 || s.x < 50 || s.x > 585 || s.y < 72 || s.y > 294) {
        s.fx?.release()
        this.shot = undefined
        const center = { x: near?.x ?? s.x, y: near?.y ?? s.y + 19 }
        this.effects.play('blast', center.x, center.y, { scale: 0.73, rate: 1.9, params: { size: 0.85 } })
        this.shake(0.15, 0.005)
        this.audioFX.tone(115, 26, 0.32, 0.08, 'triangle')
        for (const m of this.monsters) if (m.hp > 0 && dist(center, m) < 57) this.harm(m, 85)
      }
    }
    const wave = this.nova
    if (wave) {
      const u = Math.min(1, wave.time / cues.spread)
      const r = 104 * (1 - (1 - u) ** 3)
      for (const m of this.monsters)
        if (
          m.hp > 0 &&
          !wave.hit.has(m) &&
          Math.hypot(m.x - wave.origin.x, (m.y - wave.origin.y) * 1.28) < r + m.type.r
        ) {
          wave.hit.add(m)
          this.harm(m, 66)
          if (m !== this.boss) m.ice = 1.75
        }
      wave.time += dt * NOVA_SPEED
      if (u === 1) this.nova = undefined
    }
  }
  private harm(m: Foe, base: number, critical = false) {
    const damage = base + 2 * (this.profile.level - 12)
    m.hp = Math.max(0, m.hp - damage)
    m.hurt = 0.16
    m.awake = true
    this.number(m, String(damage) + (critical ? '!' : ''), critical ? '#ffdd54' : '#fff9df', m.type.h + 27)
    this.effects.play(critical ? 'crit' : 'spark', m.x, m.y, {
      scale: critical ? 0.74 : 1,
      mirror: m.x < this.hero.x,
      params: { height: Math.round(m.type.h * 0.55) },
    })
    this.audioFX.tone(150, 46, 0.1, 0.06, 'square')
    if (m !== this.boss) {
      const dir = direction(this.hero, m)
      m.x += dir.x * 6
      m.y += dir.y * 6
      ground(m)
    }
    if (m.hp) return
    m.tag.hidden = true
    m.death = 0
    const boss = m === this.boss
    this.stats.xp += boss ? 385 : m.kind === 'Slime' ? 60 : 90
    if (!boss) {
      if (this.phase === 'forest') this.stats.kills++
      this.effects.play('poof', m.x, m.y, { rate: 1.45 })
      this.drop('coin', m.x, m.y, 0.35)
    } else {
      this.phase = 'reward'
      this.phaseTime = 0
      // Summons disperse with their guardian. Only player kills grant loot.
      this.ui.clearNotice()
      for (const e of this.monsters)
        if (e.hp > 0) {
          e.hp = 0
          e.tag.hidden = true
          e.death = 0
          this.effects.play('poof', e.x, e.y, { rate: 1.45 })
        }
      this.effects.play('dissolve', m.x, m.y, {
        mirror: m.flipped,
        scale: m.type.size / 68,
        params: { actor: this.actors.treant, palette: jade },
      })
      this.shake(0.22, 0.008)
    }
  }
  private shake(duration: number, power: number) {
    if (this.profile.shake) this.cameras.main.shake(duration * 1000, power)
  }
  private damage(amount: number, from: Point) {
    if (this.hurt > 0 || this.action?.id === 7 || this.action?.id === 4 || this.end) return
    this.hurt = 0.63
    this.hp = Math.max(0, this.hp - amount)
    this.number(this.hero, '−' + amount, '#ff766e', 50)
    this.effects.play('spark', this.hero.x, this.hero.y, { mirror: from.x > this.hero.x })
    this.audioFX.tone(190, 61, 0.18, 0.04, 'sawtooth')
    this.shake(0.085, 0.004)
    if (!this.action) {
      const dir = direction(from, this.hero)
      this.hero.x += dir.x * 7
      this.hero.y += dir.y * 7
      ground(this.hero)
    }
    if (this.hp === 0) {
      this.phase = 'lost'
      this.phaseTime = 0
      this.action = undefined
      this.controls.reset()
    }
  }

  private stepEnemy(m: Foe, dt: number) {
    m.hurt -= dt
    if (m.hp <= 0) {
      m.death += dt
      return
    }
    if (this.end) return
    const boss = m === this.boss,
      h = this.hero
    const d = dist(h, m)
    m.walking = false
    if (!this.started) return
    if (m.ice > 0) {
      m.ice -= dt
      return
    }
    if (d < 125 || boss) m.awake = true
    if (!m.awake) return
    m.wait -= dt
    if (m.attack >= 0) {
      const previous = m.attack
      m.attack += dt
      const wind = m.type.wind
      if (boss) {
        const launch = wind - (m.bolt ? cues.lightning : cues.eruption)
        if (previous < launch && m.attack >= launch) {
          this.effects.play(m.bolt ? 'bolt' : 'roots', m.target.x, m.target.y, {
            layer: 'split',
            params: m.bolt ? {} : { height: 55 },
          })
        }
      }
      if (previous < wind && m.attack >= wind) {
        if (boss) {
          if (dist(m.target, h) < (m.bolt ? 42 : 34)) this.damage(m.type.attack, m)
          this.shake(0.16, 0.006)
          this.audioFX.tone(130, 22, 0.32, 0.065, 'sawtooth')
        } else {
          if (d < m.type.reach + 9) this.damage(m.type.attack, m)
          if (m.kind === 'Goblin')
            this.effects.play('slash', m.x, m.y, {
              mirror: !m.flipped,
              scale: 0.65,
              params: { palette: gold },
            })
        }
      }
      if (m.attack > wind + 0.25) {
        m.attack = -1
        m.pattern++
        m.wait = boss ? (m.hp < 361 ? 0.72 : 1.22) : 1.1
        if (boss && m.hp < 361 && this.monsters.length === 5) {
          this.spawn('Slime', 165, 199).awake = true
          this.spawn('Goblin', 462, 211).awake = true
          this.ui.notice('The Treant calls for help!')
        }
      }
      return
    }
    if (m.hurt > 0 && !boss) return
    m.flipped = h.x > m.x
    if ((boss || d < m.type.reach) && m.wait <= 0) {
      m.attack = 0
      m.target = { ...h }
      m.bolt = boss && m.pattern % 2 === 1
      if (boss) this.audioFX.tone(110, 260, 0.62, 0.028, 'triangle')
    } else if (d > (boss ? 49 : m.type.reach * 0.78)) {
      const dir = direction(m, h),
        speed = m.type.speed * dt
      const hop = m.kind === 'Slime' ? Math.max(0, Math.sin(this.clock * 8)) * 2.65 : 1
      m.x += dir.x * speed * hop
      m.y += dir.y * speed * hop
      m.walking = true
    }
    for (const e of this.monsters)
      if (e !== m && e.hp > 0) {
        const space = dist(e, m),
          overlap = e.type.r + m.type.r + 4 - space
        if (overlap > 0 && space > 0.05) {
          const nudge = (overlap * dt * (boss ? 1 : 5)) / space
          m.x += (m.x - e.x) * nudge
          m.y += (m.y - e.y) * nudge
        }
      }
    ground(m)
  }
  private stepLoot(dt: number) {
    if (this.opened >= 0) {
      const t = (this.opened += dt)
      this.box.setFrame(t < 0.13 ? 13 : t < 0.9 ? 14 : 15)
      if (t - dt < 0.13 && t >= 0.13) {
        this.effects.play('take', chest.x, chest.y, { params: { palette: gold } })
        this.stats.red++
        this.stats.blue++
        this.stats.gold += 150
        this.ui.notice('Chest opened  ·  150 gold + two potions')
      }
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]
      if ((d.delay -= dt) > 0) continue
      const distance = dist(this.hero, d)
      if (d.item === 'coin' && distance < 74 && distance > 18) {
        const dir = direction(d, this.hero)
        d.x += dir.x * dt * 180
        d.y += dir.y * dt * 180
        if (d.fx) {
          d.fx.x = d.x
          d.fx.y = d.y
        }
      }
      if (distance > 22) continue
      d.fx?.release()
      this.drops.splice(i, 1)
      this.effects.play('take', d.x, d.y + 8, {
        params: { palette: d.item === 'coin' ? gold : d.item === 'heart' ? jade : violet },
      })
      this.audioFX.pickup()
      if (d.item === 'shard') {
        this.stats.shards++
        this.number(
          this.hero,
          (this.profile.thai ? '◆  ' : 'Shard  ') + this.stats.shards + '/3',
          '#f6c7ff',
          54,
        )
      } else if (d.item === 'coin') {
        this.stats.gold += 25
        this.number(this.hero, '+25 G', '#ffe580', 52)
      } else {
        this.phase = 'won'
        this.phaseTime = 0
        this.ui.clearNotice()
        this.stats.gold += 300
        this.profile.gold += this.stats.gold
        this.profile.clears++
        this.profile.xp += this.stats.xp
        while (this.profile.xp >= 1000) {
          this.profile.level++
          this.profile.xp -= 1000
        }
        save(this.profile)
        this.controls.reset()
        this.action = undefined
        this.effects.play('heal', this.hero.x, this.hero.y, { layer: 'split', params: { palette: gold } })
      }
    }
    if (this.phase === 'forest' && this.stats.kills === 4 && this.stats.shards === 3) {
      this.phase = 'boss'
      this.phaseTime = 0
      this.boss = this.spawn('Ancient Treant', this.hero.x > 320 ? 224 : 400, 187)
      this.boss.wait = 1.45
      this.effects.play('poof', this.boss.x, this.boss.y, { scale: 1.7 })
      this.audioFX.tone(170, 42, 0.75, 0.08, 'triangle')
      this.ui.notice('Ancient Treant awakens!')
    }
    if (this.phase === 'reward' && this.phaseTime >= 1.8 && this.phaseTime - dt < 1.8) {
      this.drop('heart', this.boss!.x, this.boss!.y)
      this.ui.notice('Collect the Forest Crystal')
    }
  }
  private step(dt: number) {
    if (this.hitStop > 0) {
      this.hitStop -= dt
      return
    }
    this.clock += dt
    this.phaseTime += dt
    this.effects.update(dt)
    for (const p of this.pops) if (p.life > 0) p.life -= dt
    if (this.end) {
      if (this.phaseTime > 1.25) this.ui.open(this.phase === 'won' ? 'Stage Clear' : 'Defeated')
      return
    }
    this.hurt -= dt
    this.comboLeft -= dt
    for (let i = 0; i < this.cooldown.length; i++) this.cooldown[i] = Math.max(0, this.cooldown[i] - dt)
    this.mana = Math.min(this.maxMP, this.mana + dt * 4)
    this.controls.read(dt)
    const move = this.controls.move
    if (this.action) this.stepAction(dt)
    else if (move.x || move.y) {
      this.started = true
      this.face = { ...move }
      if (Math.abs(move.x) > 0.09) this.facingLeft = move.x < 0
      this.hero.x += move.x * dt * 110
      this.hero.y += move.y * dt * 110
      ground(this.hero)
    }
    this.stepMagic(dt)
    for (const m of this.monsters) this.stepEnemy(m, dt)
    if (!this.end) this.stepLoot(dt)
  }
  private drawPlayer() {
    const { x, y } = this.hero,
      a = this.action,
      move = this.controls.move
    const idle = this.clock % 3.45
    let frame = idle > 3.32 ? 3 : Math.sin(this.clock * 3.8) > 0.35 ? 1 : 0
    let lift = 0,
      rotation = 0,
      visible = true,
      flip = this.facingLeft
    if (this.end) frame = this.phase === 'won' ? 13 : 15
    else if (a) {
      const { id, time: t, spin } = a
      if (id === 0) {
        const wind = spin ? 0.1 : 0.115,
          hit = wind + (spin ? cues.spin : cues.slash).t
        frame = t < wind * 0.7 ? 8 : t < hit ? 9 : t < hit + 0.084 ? 10 : 11
        if (spin && t > wind && t < hit) flip = !flip
      } else if (id === 1) frame = t < 0.17 ? 8 : 12
      else if (id === 2) frame = t < cues.ice.t / NOVA_SPEED ? 9 : 11
      else if (id === 3) frame = t < cues.heal / 1.35 ? 12 : 13
      else if (id === 4) {
        frame = 0
        const u = t * BLINK_SPEED
        visible = !!(u < 0.5 ? library.vanish.actorAlpha(u) : library.appear.actorAlpha(u - 0.5))
      } else {
        frame = 15
        rotation = (t / 0.31) * 2 * Math.PI * (flip ? -1 : 1)
        lift = Math.sin((t / 0.31) * Math.PI) * 7
      }
    } else if (this.hurt > 0.48) frame = 14
    else if (move.x || move.y) {
      frame = 4 + (Math.floor(this.clock * 12) % 4)
      if (frame === 5) lift = 4
    }
    const size = frame >= 8 && frame <= 11 ? 70 : KAI_SIZE
    const roll = rotation !== 0
    this.player
      .setFrame(frame)
      .setFlipX(flip)
      .setRotation(rotation)
      .setDisplaySize(size, size)
      .setOrigin(0.5, roll ? 0.7 : 139 / 144)
      .setPosition(x, y - lift - (roll ? 14 : 0))
      .setDepth(y + 0.5)
      .setVisible(visible)
      .setAlpha(this.hurt > 0 && Math.sin(this.clock * 40) > 0 ? 0.55 : 1)
    this.terrain.fillStyle(0x17232b, 0.35).fillEllipse(x, y, 39, 11)
    if (visible && !this.end) {
      this.terrain
        .lineStyle(1, 0x553914, 0.6)
        .strokeEllipse(x, y, 46, 15)
        .lineStyle(1.3, 0xffed93, 0.95)
        .strokeEllipse(x, y, 44, 14)
      const pulse = Math.sin(this.clock * 4) * 1.6
      const top = y - 60 + pulse
      this.glow
        .fillStyle(0x30202b)
        .fillTriangle(x - 6, top - 4, x + 6, top - 4, x, top + 3)
        .fillStyle(0xffdf58)
        .fillTriangle(x - 4, top - 3, x + 4, top - 3, x, top + 1)
    }
  }
  private drawFoe(m: Foe) {
    const t = this.clock,
      boss = m === this.boss,
      slime = m.kind === 'Slime',
      dead = m.hp <= 0
    const { x, y, type } = m
    if (dead && (!boss || !library.dissolve.actorAlpha(m.death))) {
      m.sprite.setVisible(false)
      return
    }
    const phase = t * 3.3 + m.origin.x
    const hop = slime && m.walking ? Math.max(0, Math.sin(t * 8)) : 0
    let pose = 0
    if (!dead) {
      if (m.attack >= 0) pose = m.attack < type.wind ? 2 : 3
      else if (m.walking) pose = slime ? (hop > 0.3 ? 2 : 1) : Math.floor(t * 8) % 2
      else if (slime && Math.sin(phase) > 0.55) pose = 1
    }
    const lift = hop * 9
    const breathe = dead || m.ice > 0 ? 0 : Math.sin(phase) * 1.4
    const scale = boss && dead ? 97 : type.size
    m.sprite
      .setFrame(type.frame + pose)
      .setDepth(y)
      .setPosition(x, y - lift)
      .setFlipX(m.flipped)
      .setDisplaySize(scale, scale + breathe)
      .setAlpha(m.hurt > 0.08 ? 0.56 : 1)
    if (boss && !dead && m.y > this.hero.y && Math.abs(m.x - this.hero.x) < 45 && m.y - this.hero.y < 65)
      m.sprite.setAlpha(0.7)
    this.terrain.fillStyle(0x231832, 0.29).fillEllipse(x, y, type.r * 2.3, type.r * 0.6)
    if (m.ice > 0) {
      this.glow.fillStyle(0x73f4ff, 0.34).fillEllipse(x, y - type.h * 0.52, type.r * 2.55, type.h + 6)
      this.glow.lineStyle(1.3, 0xe0ffff, 0.94).strokeEllipse(x, y - type.h * 0.52, type.r * 2.55, type.h + 6)
    }
    if (!dead && !boss) {
      m.tag.classList.toggle('crowded', dist(m, this.hero) < 39 && m.y > this.hero.y - 9)
      this.ui.position(m.tag, x, y - type.h - 4 - lift)
      m.bar.style.width = (100 * m.hp) / type.hp + '%'
    }
    if (!dead && m.attack >= 0 && m.attack < type.wind) {
      const center = boss ? m.target : m,
        p = m.attack / type.wind
      const r = boss ? (m.bolt ? 42 : 34) : type.reach + 9
      this.terrain
        .fillStyle(0xe12433, 0.16)
        .fillCircle(center.x, center.y, r)
        .lineStyle(1.5, 0xfff1a1, 0.9)
        .strokeCircle(center.x, center.y, r + 1)
        .lineStyle(1.5, 0xdc2228, 0.97)
        .strokeCircle(center.x, center.y, r)
        .fillStyle(0xff2031, 0.28)
        .fillCircle(center.x, center.y, r * p)
      if (boss) this.terrain.lineStyle(1.4, 0xffffff, 0.9).strokeCircle(center.x, center.y, r * p)
    }
  }
  private renderWorld(seconds: number) {
    this.ui.camera(this.view, seconds)
    this.terrain.clear()
    this.glow.clear()
    const goal = this.controls.destination
    if (goal && !goal.kind) this.terrain.lineStyle(1.5, 0xffffff, 0.9).strokeEllipse(goal.x, goal.y, 14, 6)
    this.terrain.fillStyle(0x301925, 0.32).fillEllipse(chest.x, chest.y, 44, 10)
    if (this.opened < 0) {
      // Twinkles over the latch. Collection itself uses PixelFX's collect burst.
      for (let i = 0; i < 4; i++) {
        const u = (this.clock * 0.8 + i * 0.25) % 1
        const x = chest.x + Math.sin(i * 7 + 3) * 22,
          y = chest.y - 42 * u - 4
        const r = 2.7 * Math.sin(u * Math.PI)
        this.glow
          .fillStyle(0xffe556, 0.5)
          .fillCircle(x, y, r + 1)
          .fillStyle(0xfffec4, 1)
          .fillRect(x - r, y - 0.6, r * 2, 1.2)
          .fillRect(x - 0.6, y - r, 0.1 + 1, r * 2)
      }
    }
    this.drawPlayer()
    for (const m of this.monsters) this.drawFoe(m)
    for (const p of this.pops) {
      if (p.life <= 0) {
        p.text.setVisible(false)
        continue
      }
      const u = 1 - p.life / 0.82
      p.text
        .setPosition(p.x, p.y - 25 * Math.sqrt(u))
        .setScale(1 + 0.28 * Math.sin(Math.min(1, u * 5) * Math.PI))
        .setAlpha(Math.min(1, p.life * 4))
    }
    this.effects.render(this.view)
    this.ui.update(seconds)
  }
  update(_time: number, ms: number) {
    if (!this.ui || this.ui.panel) return
    const seconds = Math.min(ms / 1000, 0.1)
    this.accumulator += seconds
    const step = 1 / 120
    while (this.accumulator + 1e-8 >= step && !this.ui.panel) {
      this.step(step)
      this.accumulator -= step
    }
    this.renderWorld(seconds)
  }
}
