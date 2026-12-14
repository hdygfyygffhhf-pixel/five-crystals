// Public runtime contract of patch-gg/pixelfx 0.3.1, which ships JavaScript.
declare module 'pixelfx' {
  export type FxFrame = { w: number; h: number; color: Uint32Array; light: Uint32Array }
  export type FxModule = {
    meta: { name: string; size: number[]; origin: number[]; duration: number; loop: boolean }
  }
  export interface Instance {
    readonly t: number
    update(dt: number): void
    draw(frame: FxFrame, layer?: 'back' | 'front'): void
    done(): boolean
    stop(): void
  }
  export function createFrame(w: number, h: number): FxFrame
  export function clearFrame(frame: FxFrame): FxFrame
  export function createFx(mod: FxModule, options?: Record<string, unknown>): Instance
  export function composite(frame: FxFrame, out: Uint8ClampedArray): Uint8ClampedArray
}
declare module 'pixelfx/fx/*' {
  export const meta: import('pixelfx').FxModule['meta']
  export const act: { hits: { t: number; stop?: number; shake?: number; amp?: number }[] }
  export function actorAlpha(t: number): number
}
