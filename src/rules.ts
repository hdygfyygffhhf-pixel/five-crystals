import type { Point } from './effects'

export const skills = [
  {
    name: 'Sword Slash',
    key: 'J',
    cost: 0,
    cd: 0.38,
    desc: 'Cut through a forward arc. Chain three attacks for a spinning finisher.',
  },
  {
    name: 'Fireball',
    key: '1',
    cost: 14,
    cd: 1.35,
    desc: 'Hurl a blazing orb at the nearest foe. It explodes on contact.',
  },
  {
    name: 'Frost Nova',
    key: '2',
    cost: 26,
    cd: 4,
    desc: 'Release a wave of ice that damages and freezes nearby foes.',
  },
  { name: 'Heal', key: '3', cost: 18, cd: 5, desc: 'Restore 170 HP in a ring of light.' },
  {
    name: 'Blink',
    key: '4',
    cost: 10,
    cd: 2.1,
    desc: 'Teleport in your movement direction and avoid damage.',
  },
  { name: 'Health Potion', key: 'Q', cost: 0, cd: 2, desc: 'Restore 200 HP instantly.' },
  { name: 'Mana Potion', key: 'R', cost: 0, cd: 2, desc: 'Restore 75 MP instantly.' },
  { name: 'Dodge', key: 'Space', cost: 0, cd: 0.95, desc: 'Roll through danger. Move to choose direction.' },
]
export const chest = { x: 209, y: 251 }
export const monsters = {
  Slime: { hp: 78, speed: 32, attack: 29, reach: 27, wind: 0.48, size: 61, r: 15, frame: 0, h: 30, level: 7 },
  Goblin: {
    hp: 120,
    speed: 51,
    attack: 43,
    reach: 36,
    wind: 0.43,
    size: 61,
    r: 17,
    frame: 4,
    h: 39,
    level: 8,
  },
  'Ancient Treant': {
    hp: 720,
    speed: 24,
    attack: 88,
    reach: 300,
    wind: 0.98,
    size: 97,
    r: 30,
    frame: 8,
    h: 75,
    level: 15,
  },
}
export type Species = keyof typeof monsters
export const clamp = (a: number, b: number, c: number) => Math.max(b, Math.min(c, a))
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export function direction(a: Point, b: Point) {
  const d = dist(a, b) || 1
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d }
}
// Walkable bounds follow the tree line, stream, right fence and lower bushes.
export function ground(p: Point) {
  p.y = clamp(p.y, 115, 284)
  const top = Math.max(0, 161 - p.y),
    bottom = Math.max(0, p.y - 245)
  p.x = clamp(p.x, 92 + 0.95 * top + 0.87 * bottom, 533 - 0.85 * top - 0.9 * bottom)
  return p
}
export function insideArc(from: Point, aim: Point, target: Point, radius: number) {
  const d = dist(from, target)
  return d < 53 + radius && (d < 15 || (target.x - from.x) * aim.x + (target.y - from.y) * aim.y > d * 0.32)
}
export const makeProfile = () => ({
  level: 12,
  xp: 684,
  gold: 1250,
  clears: 0,
  thai: navigator.language.startsWith('th'),
  shake: true,
  sound: true,
  economy: false,
})
export type Profile = ReturnType<typeof makeProfile>
const storage = 'emerald-forest-v1'
export function load(): Profile {
  try {
    return { ...makeProfile(), ...JSON.parse(localStorage.getItem(storage) ?? '{}') }
  } catch {
    return makeProfile()
  }
}
export function save(p: Profile) {
  try {
    localStorage.setItem(storage, JSON.stringify(p))
  } catch {
    /* private browsing */
  }
}
