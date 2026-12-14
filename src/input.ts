import type { Forest } from './forest'
import { ground, type Species } from './rules'
import type { Point } from './effects'

const binds: Record<string, number> = {
  KeyJ: 0,
  Digit1: 1,
  Digit2: 2,
  Digit3: 3,
  Digit4: 4,
  KeyQ: 5,
  KeyR: 6,
  Space: 7,
}
const panels: Record<string, string> = {
  KeyI: 'Inventory',
  KeyK: 'Skills',
  KeyM: 'Map',
  KeyP: 'Paused',
  Escape: 'Paused',
  KeyH: 'Controls',
  Slash: 'Controls',
}
export type Destination = Point & { kind?: Species | 'chest'; hp?: number }

export class Controls {
  held = new Set<string>()
  move = { x: 0, y: 0 }
  destination?: Destination
  private abort = new AbortController()
  private stickX = 0
  private stickY = 0
  private pending?: { id: number; remaining: number; target?: Point }
  private press = -1
  private stickID = -1
  private stick: HTMLElement
  private knob: HTMLElement
  constructor(private scene: Forest) {
    const signal = this.abort.signal
    this.stick = document.getElementById('stick')!
    this.knob = this.stick.firstElementChild as HTMLElement
    const world = document.getElementById('stage')!
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.metaKey || e.altKey || e.ctrlKey) return
        if (e.code in binds || e.code.startsWith('Arrow')) e.preventDefault()
        if (e.repeat) return
        scene.audioFX.unlock()
        if (panels[e.code]) {
          scene.ui.open(e.code === 'Escape' && scene.ui.panel ? '' : panels[e.code])
          return
        }
        if (scene.ui.panel) return
        this.held.add(e.code)
        if (e.code in binds) this.request(binds[e.code])
        if (e.code === 'KeyE') scene.interact()
      },
      { signal },
    )
    window.addEventListener('keyup', (e) => this.held.delete(e.code), { signal })
    window.addEventListener('blur', () => this.reset(), { signal })
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          this.reset()
          if (!scene.ui.panel && scene.started) scene.ui.open('Paused')
        }
      },
      { signal },
    )
    window.addEventListener('pointerdown', () => scene.audioFX.unlock(), { signal, capture: true })
    world.addEventListener(
      'pointerdown',
      (e) => {
        if (scene.ui.panel) return
        const r = world.getBoundingClientRect()
        const p = { x: ((e.clientX - r.x) * 640) / r.width, y: ((e.clientY - r.y) * 360) / r.height }
        this.destination = scene.findAt(p) ?? ground(p)
        scene.started = true
      },
      { signal },
    )
    const drag = (e: PointerEvent) => {
      if (this.stickID !== e.pointerId) return
      const r = this.stick.getBoundingClientRect(),
        size = r.width * 0.37
      const x = (e.clientX - r.x - r.width / 2) / size,
        y = (e.clientY - r.y - r.height / 2) / size
      const mag = Math.max(1, Math.hypot(x, y))
      this.stickX = x / mag
      this.stickY = y / mag
      this.knob.style.transform = 'translate(' + this.stickX * size + 'px,' + this.stickY * size + 'px)'
    }
    this.stick.addEventListener(
      'pointerdown',
      (e) => {
        this.stickID = e.pointerId
        this.stick.setPointerCapture(this.stickID)
        drag(e)
      },
      { signal },
    )
    this.stick.addEventListener('pointermove', drag, { signal })
    document.getElementById('actions')!.addEventListener(
      'pointerdown',
      (e) => {
        const slot = (e.target as HTMLElement).closest<HTMLElement>('[data-slot]')
        if (!slot || scene.ui.panel) return
        const id = Number(slot.dataset.slot)
        if (id === 0) this.press = e.pointerId
        this.request(id)
      },
      { signal },
    )
    const release = (e: PointerEvent) => {
      if (this.press === e.pointerId) this.press = -1
      if (this.stickID === e.pointerId) this.releaseStick()
    }
    window.addEventListener('pointerup', release, { signal })
    window.addEventListener('pointercancel', release, { signal })
  }
  private request(id: number, target?: Point) {
    // Keep one intentional press through the last fraction of a recovery.
    // Hold-to-attack never replaces a spell, a dodge or a click on a foe.
    this.pending = { id, remaining: 0.22, target }
  }
  private releaseStick() {
    this.stickID = -1
    this.stickX = this.stickY = 0
    this.knob.style.transform = ''
  }
  reset() {
    this.releaseStick()
    this.held.clear()
    this.pending = undefined
    this.press = -1
    this.destination = undefined
    this.move.x = this.move.y = 0
  }
  destroy() {
    this.abort.abort()
  }
  read(dt: number) {
    const held = (a: string, b: string) => Number(this.held.has(a) || this.held.has(b))
    let x = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + this.stickX
    let y = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp') + this.stickY
    const goal = this.destination,
      hero = this.scene.hero
    if (Math.hypot(x, y) > 0.12) this.destination = undefined
    else if (goal) {
      const dx = goal.x - hero.x,
        dy = goal.y - hero.y,
        d = Math.hypot(dx, dy)
      if (goal.hp === 0 || d < (goal.kind === 'chest' ? 33 : goal.kind ? 44 : 3)) {
        this.destination = undefined
        if (goal.kind === 'chest') this.scene.interact()
        else if (goal.kind && goal.hp) this.request(0, goal)
      } else {
        x = dx / d
        y = dy / d
      }
    } else x = y = 0
    const length = Math.max(1, Math.hypot(x, y))
    this.move.x = x / length
    this.move.y = y / length
    const p = this.pending
    if (p) {
      if (this.scene.ready(p.id)) {
        this.pending = undefined
        this.scene.cast(p.id, p.target)
      } else if ((p.remaining -= dt) <= 0) this.pending = undefined
    } else if ((this.held.has('KeyJ') || this.press !== -1) && this.scene.ready(0)) this.scene.cast(0)
  }
}
