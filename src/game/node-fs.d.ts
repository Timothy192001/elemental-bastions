// Minimal typing for the node:fs calls used by the standalone asset tests (no @types/node; see node-assert.d.ts).
declare module 'node:fs' {
  interface Stats {
    size: number
    isDirectory(): boolean
  }
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function readdirSync(path: string): string[]
  export function statSync(path: string): Stats
  export function existsSync(path: string): boolean
}
