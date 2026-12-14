import Phaser from 'phaser'
import '@fontsource/bree-serif/latin-400.css'
import '@fontsource/mitr/thai-500.css'
import '@fontsource/nunito/latin-800.css'
import '@fontsource/nunito/latin-900.css'
import './style.css'
import { Forest } from './forest'

const game = new Phaser.Game({
  type: Phaser.CANVAS,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#243a39',
  pixelArt: true,
  roundPixels: true,
  audio: { noAudio: true },
  input: { keyboard: false, mouse: false, touch: false },
  scene: [Forest],
  banner: false,
  fps: { target: 60 },
  disableContextMenu: true,
})
if (import.meta.env.DEV) Object.assign(window, { forestGame: game })
