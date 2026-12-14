// Short, synthesized cues. A user gesture unlocks the audio device.
export class Chimes {
  private ctx?: AudioContext
  enabled = true
  unlock() {
    if (!this.enabled || !window.AudioContext) return
    this.ctx ??= new AudioContext()
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }
  tone(from: number, to: number, duration = 0.13, gain = 0.045, type: OscillatorType = 'sine', wait = 0) {
    if (!this.enabled || !this.ctx) return
    const ctx = this.ctx,
      start = ctx.currentTime + wait,
      osc = ctx.createOscillator(),
      vol = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, start)
    osc.frequency.exponentialRampToValueAtTime(to, start + duration)
    vol.gain.setValueAtTime(0.0001, start)
    vol.gain.linearRampToValueAtTime(gain, start + 0.009)
    vol.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(vol).connect(ctx.destination)
    osc.start(start)
    osc.stop(start + duration + 0.01)
  }
  pickup(root = 740) {
    this.tone(root, root, 0.17)
    this.tone(root * 1.5, root * 1.5, 0.25, 0.04, 'sine', 0.075)
  }
}
