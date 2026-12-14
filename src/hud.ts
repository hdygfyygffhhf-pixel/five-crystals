import { translate } from './locale'
import Phaser from 'phaser'
import type { Forest } from './forest'
import { chest, clamp, dist, save, skills } from './rules'
const icon = (id: number) =>
  '<i class="icon" style="--col:' + (id % 4) + ';--row:' + Math.floor(id / 4) + '"></i>'
const get = (id: string) => document.getElementById(id)!
const number = (n: number) => n.toLocaleString('en-US')
const write = (id: string, value: string | number) => {
  const el = get(id)
  if (el.textContent !== String(value)) el.textContent = String(value)
}
const controls = (th: boolean) => `<div class="bindings">
 <span><kbd>WASD</kbd> ${th ? 'เดิน' : 'Move'}</span><span><kbd>J</kbd> ${th ? 'โจมตี' : 'Attack'}</span>
 <span><kbd>Space</kbd> ${th ? 'หลบ' : 'Dodge'}</span><span><kbd>E</kbd> ${th ? 'โต้ตอบ' : 'Interact'}</span>
</div>`
const primary = (action: string, text: string) =>
  '<button class="primary" data-do="' + action + '">' + text + '</button>'
export class Hud {
  panel = ''
  private signal = new AbortController()
  private world = get('stage')
  private root = get('hud')
  private textTime = 0
  private paintTime = 0
  private mini: HTMLCanvasElement
  private dx = 0
  private dy = 0
  private size = 0
  private initialized = false
  private slots: HTMLElement[]
  private menuStates = ['Inventory', 'Skills', 'Quest', 'Settings']
  constructor(private scene: Forest) {
    this.root.innerHTML = `
      <section id="hero" class="corner">
        <div class="stats panel">
          <div class="identity"><strong>Kai</strong><span id="level"></span></div>
          <div class="bar health"><div id="hpFill"></div><b>HP</b><span id="hp"></span></div>
          <div class="bar mana"><div id="mpFill"></div><b>MP</b><span id="mp"></span></div>
        </div>
        <div class="portrait panel"><div></div></div>
        <button id="wealth" data-do="Inventory" class="panel">${icon(12)}<b id="gold"></b><span></span>${icon(7)}<b id="shards"></b></button>
      </section>
      <div id="location" class="panel"><span class="ornament"></span>Emerald Forest<span class="ornament"></span></div>
      <section id="bossBar" hidden class="panel"><strong>Ancient Treant</strong><div class="bar health"><div id="bossFill"></div><span id="bossHp"></span></div></section>
      <nav id="menu">${this.menuStates.map((n, i) => `<button class="panel" aria-label="${n}" title="${n}" data-do="${n}">${icon([8, 14, 9, 10][i])}</button>`).join('')}</nav>
      <section class="panel" id="quest">
       <button data-do="collapse"><span class="gem"></span><strong id="objective">The Lost Crystal</strong><span class="caret"></span></button>
       <div id="steps">
        <div><span class="tick"></span><span id="foes">Defeat monsters</span><b id="killCount"></b></div>
        <div><span class="tick"></span><span id="gems">Collect shards</span><b id="gemCount"></b></div>
       </div>
      </section>
      <button id="bindings" data-do="Controls" aria-label="Controls">${controls(scene.profile.thai)}</button>
      <button id="mini" data-do="Map" aria-label="Open map"><canvas width="320" height="180" id="terrain"></canvas><b>N</b><span>+</span></button>
      <div id="stick"><span></span></div>
      <div id="actions">
        <div id="belt" class="panel">
          ${skills
            .map(
              (
                s,
                i,
              ) => `<button class="ability slot${i}" data-slot="${i}" aria-label="${s.name}">${icon(i === 7 ? 4 : i)}<span class="cover"></span><em></em>
            <kbd>${s.key}</kbd>${[5, 6].includes(i) ? '<b id="qty' + i + '"></b>' : ''}</button>`,
            )
            .join('')}
        </div>
        <div id="experience" class="panel"><b>EXP</b><div class="bar"><div id="xpFill"></div><span id="xp"></span></div></div>
      </div>
      <div id="notice" role="status"></div>
      <button id="interact" data-do="open" class="panel" hidden><kbd>E</kbd> Open chest</button>
      <div id="tip" class="panel" hidden></div>
      <div id="overlay" hidden><section id="dialog" class="panel" role="dialog" aria-modal="true"></section></div>`
    this.localize()
    this.slots = Array.from(this.root.querySelectorAll<HTMLElement>('.ability'))
    this.mini = get('terrain') as HTMLCanvasElement
    const signal = this.signal.signal
    for (const button of this.slots) {
      button.addEventListener(
        'pointerenter',
        (e) => {
          if (e.pointerType !== 'mouse' || this.panel) return
          const skill = skills[Number(button.dataset.slot)]
          get('tip').innerHTML =
            '<strong>' +
            this.t(skill.name) +
            '</strong><small>' +
            (skill.cost ? skill.cost + ' MP  ·  ' : '') +
            skill.cd +
            's</small><div>' +
            this.t(skill.desc) +
            '</div>'
          get('tip').hidden = false
        },
        { signal },
      )
      button.addEventListener('pointerleave', () => (get('tip').hidden = true), { signal })
      button.addEventListener('pointerdown', () => (get('tip').hidden = true), { signal })
      button.addEventListener(
        'click',
        (e) => {
          if (e.detail === 0) scene.cast(Number(button.dataset.slot))
        },
        { signal },
      )
    }
    this.root.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement
        const cmd = target.closest<HTMLElement>('[data-do]')?.dataset.do
        if (cmd) this.command(cmd)
        else if (target.id === 'overlay' && !this.final) this.open('')
      },
      { signal },
    )
    window.addEventListener(
      'resize',
      () => {
        this.initialized = false
        this.camera(new Phaser.Geom.Rectangle(), 0)
      },
      { signal },
    )
  }
  private t(key: string) {
    return translate(key, this.scene.profile.thai)
  }
  private localize() {
    const th = this.scene.profile.thai
    document.documentElement.lang = th ? 'th' : 'en'
    const pair = (id: string, key: string) => write(id, this.t(key))
    pair('objective', 'The Lost Crystal')
    pair('foes', 'Defeat monsters')
    pair('gems', 'Collect shards')
    get('bindings').innerHTML = controls(th)
    get('location').childNodes[1].textContent = this.t('Emerald Forest')
    get('interact').lastChild!.textContent = ' ' + this.t('Open chest')
    get('bossBar').firstElementChild!.textContent = this.t('Ancient Treant')
    get('hero').querySelector('strong')!.textContent = this.t('Kai')
    for (const m of this.scene.monsters) m.tag.childNodes[1].textContent = ' ' + this.t(m.kind)
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('#menu button')) {
      button.title = this.t(button.dataset.do!)
      button.setAttribute('aria-label', button.title)
    }
    for (const btn of this.root.querySelectorAll<HTMLElement>('[data-slot]'))
      btn.setAttribute('aria-label', this.t(skills[Number(btn.dataset.slot)].name))
    get('mini').setAttribute('aria-label', this.t('Open map'))
  }
  destroy() {
    this.signal.abort()
    this.root.replaceChildren()
  }
  camera(view: Phaser.Geom.Rectangle, dt: number) {
    const w = innerWidth,
      h = innerHeight
    const k = Math.max(w / 640, h / 360)
    const width = 640 * k,
      height = 360 * k
    const center = this.scene.hero
    const tx = clamp((center.x * 0.93 + 320 * 0.07) * k - w / 2, 0, width - w)
    const ty = clamp(center.y * k - h * 0.57, 0, height - h)
    const follow = this.initialized ? 1 - Math.exp(-10 * dt) : 1
    this.dx += (tx - this.dx) * follow
    this.dy += (ty - this.dy) * follow
    view.setTo(this.dx / k, this.dy / k, w / k, h / k)
    if (k !== this.size || !this.initialized) {
      this.size = k
      this.initialized = true
      this.world.style.width = width + 'px'
      this.world.style.height = height + 'px'
      document.documentElement.style.fontSize = clamp(Math.min(w / 1280, h / 720), 0.72, 1.68) * 16 + 'px'
    }
    this.world.style.transform =
      'translate3d(' + Math.round(-this.dx) + 'px,' + Math.round(-this.dy) + 'px,0)'
  }
  label(kind: string, level: number) {
    const tag = document.createElement('div')
    tag.className = 'label'
    tag.innerHTML = '<span>Lv. ' + level + '</span> ' + this.t(kind) + '<div><i></i></div>'
    tag.hidden = kind === 'Ancient Treant'
    this.world.appendChild(tag)
    return { tag, bar: tag.querySelector('i')! }
  }
  position(tag: HTMLElement, x: number, y: number) {
    tag.style.left = (x / 640) * 100 + '%'
    tag.style.top = (y / 360) * 100 + '%'
  }
  private command(cmd: string) {
    const s = this.scene
    switch (cmd) {
      case 'collapse':
        get('quest').classList.toggle('closed')
        break
      case 'open':
        s.interact()
        break
      case 'resume':
        this.open('')
        break
      case 'replay':
        s.resetRun()
        break
      case 'red':
      case 'blue':
        this.open('')
        s.cast(cmd === 'red' ? 5 : 6)
        break
      case 'language':
        s.profile.thai = !s.profile.thai
        save(s.profile)
        this.localize()
        this.open('Settings')
        break
      case 'sound':
      case 'shake':
      case 'economy':
        s.profile[cmd] = !s.profile[cmd]
        s.audioFX.enabled = s.profile.sound
        s.effects.low = s.profile.economy || matchMedia('(pointer:coarse)').matches
        save(s.profile)
        this.open('Settings')
        break
      default:
        this.open(cmd)
    }
  }
  private get final() {
    return ['Stage Clear', 'Defeated'].includes(this.panel)
  }
  open(name: string) {
    if (this.final && this.scene.phase !== 'forest') return
    this.panel = name
    this.scene.controls?.reset()
    get('tip').hidden = true
    get('overlay').hidden = !name
    if (!name) return
    const s = this.scene,
      a = s.stats,
      p = s.profile,
      th = p.thai
    const t = (key: string) => this.t(key)
    const action = (key: string, label: string) => primary(key, t(label))
    const totals = `<div class="totals"><span>${icon(12)} ${number(a.gold)} ${t('Gold')}</span><span>${icon(7)} ${a.shards}/3 ${th ? 'ชิ้น' : 'Shards'}</span><span>+${a.xp} EXP</span></div>`
    const card = (id: number, title: string, line: string, extra = '') =>
      `<div class="row">${icon(id)}<div><strong>${t(title)}</strong><div>${t(line)}</div></div>${extra}</div>`
    let html = ''
    switch (name) {
      case 'Inventory':
        html =
          card(12, 'Gold', number(p.gold + a.gold) + (th ? ' เหรียญ' : ' coins')) +
          card(7, 'Crystal shards', a.shards + (th ? ' / 3 ชิ้น' : ' of 3 recovered')) +
          card(5, t('Health Potion') + ' × ' + a.red, 'Restores 200 HP', action('red', 'Use')) +
          card(6, t('Mana Potion') + ' × ' + a.blue, 'Restores 75 MP', action('blue', 'Use')) +
          card(15, 'Forest Crystal', p.clears + (th ? ' ชิ้น' : ' collected on completed runs'))
        break
      case 'Skills':
        html = skills
          .slice(0, 5)
          .map((v, i) =>
            card(
              i,
              t(v.name) + ' · ' + v.key,
              t(v.desc) + ' ' + (v.cost ? v.cost + ' MP · ' : '') + v.cd + 's',
            ),
          )
          .join('')
        break
      case 'Quest':
        html =
          card(
            15,
            'The Lost Crystal',
            'Recover the Forest Crystal from the Ancient Treant in Emerald Forest.',
          ) +
          card(0, t('Defeat monsters · ') + a.kills + '/4', 'Defeat the two slimes and two goblins.') +
          card(
            7,
            t('Collect shards · ') + a.shards + '/3',
            'Walk over the three floating purple shards to collect them.',
          ) +
          card(
            9,
            'Ancient Treant',
            'Complete both objectives, dodge the marked ground, and defeat the guardian. Pick up its green crystal to finish.',
          )
        break
      case 'Map':
        html =
          '<canvas id="bigmap" width="640" height="360"></canvas><p class="legend"><b>▲ Kai</b> <b>● Monster</b> <b>◆ Shard</b> <b>■ Chest</b></p>'
        break
      case 'Controls':
        html =
          controls(th) +
          (th
            ? '<p>ใช้ WASD ปุ่มลูกศร หรือจอยสัมผัสเพื่อเดิน แตะพื้นเพื่อเดินไปยังจุดนั้น หรือแตะมอนสเตอร์เพื่อเข้าไปโจมตี</p><p>กด J หรือปุ่มดาบค้างไว้เพื่อโจมตีต่อเนื่องสามครั้ง กด Space หรือปุ่มลูกศรคู่เพื่อกลิ้งหลบ</p><p>1 ลูกไฟ · 2 ระเบิดน้ำแข็ง · 3 ฟื้นพลัง · 4 พริบตา<br>Q ยาฟื้นพลัง · R ยาฟื้นมานา · M แผนที่ · Esc หยุด</p>'
            : '<p>Use WASD, arrow keys, or the touch stick to move. Tap the ground to walk or tap a monster to approach and strike.</p><p>Hold J or the sword button for a three-hit combo. Press Space or tap Dodge to roll.</p><p>1 Fireball · 2 Frost Nova · 3 Heal · 4 Blink<br>Q Health · R Mana · M Map · Esc Pause</p>')
        break
      case 'Paused':
        html = action('resume', 'Resume') + action('Controls', 'Controls') + action('Settings', 'Settings')
        break
      case 'Settings':
        html =
          [
            ['sound', 'Sound effects'],
            ['shake', 'Camera shake'],
            ['economy', 'Reduce effect frame rate'],
          ]
            .map(
              ([key, label]) =>
                '<div class="row"><strong>' +
                t(label) +
                '</strong>' +
                action(key, p[key as 'sound' | 'shake' | 'economy'] ? 'On' : 'Off') +
                '</div>',
            )
            .join('') +
          '<div class="row"><strong>Language / ภาษา</strong>' +
          primary('language', th ? 'English' : 'ภาษาไทย') +
          '</div><div class="choices">' +
          action('Controls', 'Controls') +
          action('Restart', 'Restart stage') +
          '</div>' +
          (import.meta.env.VITE_GAME_DOWNLOAD === 'yes'
            ? '<a class="download" href="./Five-Crystals.zip" download>Download game &amp; source</a>'
            : '')
        break
      case 'Restart':
        html =
          (th
            ? '<p>เริ่มด่านใหม่และทิ้งรางวัลที่ยังไม่ได้บันทึกหรือไม่</p>'
            : '<p>Leave this run and start over? Unbanked rewards will be lost.</p>') +
          action('replay', 'Restart stage') +
          action('resume', 'Cancel')
        break
      case 'Stage Clear':
        html =
          icon(15) +
          (th
            ? '<h3>ได้รับคริสตัลพฤกษา</h3>' +
              totals +
              '<p>เลเวล ' +
              p.level +
              ' · ผ่านแล้ว ' +
              p.clears +
              ' ครั้ง</p>'
            : '<h3>Forest Crystal recovered</h3>' +
              totals +
              '<p>Level ' +
              p.level +
              ' · ' +
              p.clears +
              ' successful ' +
              (p.clears === 1 ? 'run' : 'runs') +
              '</p>') +
          action('replay', 'Play again')
        break
      case 'Defeated':
        html =
          (th
            ? '<p>กลิ้งหลบวงสีแดง แล้วโจมตีขณะผู้พิทักษ์กำลังพัก</p>'
            : '<p>Try rolling out of the red circles, then attack during the Treant’s recovery.</p>') +
          action('replay', 'Try again')
        break
    }
    get('dialog').innerHTML =
      '<header><h2>' +
      t(name) +
      '</h2>' +
      (!this.final ? '<button aria-label="Close" data-do="resume">×</button>' : '') +
      '</header>' +
      html
    if (name === 'Map' && th)
      get('dialog').querySelector('.legend')!.innerHTML = '<b>▲ ไค</b> <b>● ศัตรู</b> <b>◆ ผลึก</b> <b>■ หีบ</b>'
    if (name === 'Map') this.map(get('bigmap') as HTMLCanvasElement)
  }
  private map(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d')!
    const s = this.scene
    ctx.save()
    ctx.scale(canvas.width / 640, canvas.height / 360)
    ctx.drawImage(s.textures.get('grove').getSourceImage() as HTMLImageElement, 0, 0, 640, 360)
    ctx.fillStyle = '#041f2852'
    ctx.fillRect(0, 0, 640, 360)
    ctx.strokeStyle = '#140f25'
    ctx.lineWidth = 5
    const mark = (x: number, y: number, r: number, c: string, square = false) => {
      ctx.beginPath()
      ctx.fillStyle = c
      if (square) ctx.rect(x - r, y - r, 2 * r, 2 * r)
      else ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    for (const m of s.monsters) if (m.hp > 0) mark(m.x, m.y, m === s.boss ? 17 : 11, '#ff433a')
    for (const d of s.drops)
      if (d.item !== 'coin') mark(d.x, d.y, 10, d.item === 'heart' ? '#3affab' : '#da73ff')
    if (s.opened < 0) mark(chest.x, chest.y, 11, '#f9a62e', true)
    ctx.translate(s.hero.x, s.hero.y)
    ctx.rotate(Math.atan2(s.face.y, s.face.x) + Math.PI / 2)
    ctx.fillStyle = '#fff44c'
    ctx.beginPath()
    ctx.moveTo(0, -26)
    ctx.lineTo(19, 18)
    ctx.lineTo(0, 10)
    ctx.lineTo(-19, 18)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }
  notice(text: string) {
    get('notice').textContent = this.t(text)
    get('notice').classList.add('show')
    this.textTime = 1.72
  }
  clearNotice() {
    get('notice').classList.remove('show')
    this.textTime = 0
    this.paintTime = 0
  }
  update(dt: number) {
    if (this.textTime > 0 && (this.textTime -= dt) <= 0) this.clearNotice()
    const s = this.scene,
      p = s.profile,
      a = s.stats,
      won = s.phase === 'won'
    if ((this.paintTime -= dt) > 0) return
    this.paintTime = 0.05
    write('level', 'Lv. ' + (p.level + (won ? 0 : Math.floor((p.xp + a.xp) / 1000))))
    write('hp', s.hp + ' / ' + s.maxHP)
    write('mp', Math.floor(s.mana) + ' / ' + s.maxMP)
    get('hpFill').style.width = (s.hp / s.maxHP) * 100 + '%'
    get('mpFill').style.width = (s.mana / s.maxMP) * 100 + '%'
    write('gold', number(p.gold + (won ? 0 : a.gold)))
    write('shards', a.shards)
    const xp = (p.xp + (won ? 0 : a.xp)) % 1000
    write('xp', number(xp) + ' / 1,000')
    get('xpFill').style.width = Math.min(xp / 10, 100) + '%'
    write('qty5', a.red)
    write('qty6', a.blue)
    write('killCount', a.kills + '/4')
    write('gemCount', a.shards + '/3')
    get('killCount').parentElement!.classList.toggle('done', a.kills === 4)
    get('gemCount').parentElement!.classList.toggle('done', a.shards === 3)
    get('quest').hidden = !!s.boss
    get('bossBar').hidden = !s.boss?.hp
    get('location').hidden = !!s.boss?.hp
    if (s.boss) {
      write('bossHp', s.boss.hp + ' / ' + s.boss.type.hp)
      get('bossFill').style.width = (s.boss.hp / s.boss.type.hp) * 100 + '%'
    }
    for (let i = 0; i < this.slots.length; i++) {
      const btn = this.slots[i],
        left = s.cooldown[i]
      ;(btn.children[1] as HTMLElement).style.height = (left / skills[i].cd) * 100 + '%'
      btn.children[2].textContent =
        left > 0 && i !== 0 ? (left < 1 ? left.toFixed(1) : String(Math.ceil(left))) : ''
      btn.classList.toggle('empty', s.mana < skills[i].cost || (i === 5 && !a.red) || (i === 6 && !a.blue))
    }
    get('interact').hidden = s.opened >= 0 || dist(chest, s.hero) > 40
    this.map(this.mini)
  }
}
