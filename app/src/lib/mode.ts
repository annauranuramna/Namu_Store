export const DEMO = import.meta.env.MODE === 'demo'

export const KUNCI_DEMO = 'namu-demo-v1'

export type HasilResetDemo = { ok: boolean }

declare global {
  interface Window {
    namuDemo?: { reset: () => Promise<HasilResetDemo> }
  }
}
