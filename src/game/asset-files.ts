// Test helper (Node only, never imported by the game): lists the files under public/ and reads sources.json.
// Run from the repo root (npm test does).
import { readFileSync, readdirSync, statSync } from 'node:fs'
import type { AssetFile, AssetRecord } from './asset-rules.ts'

export function publicFiles(dir = 'public', rel = ''): AssetFile[] {
  const out: AssetFile[] = []
  for (const name of readdirSync(dir)) {
    const full = `${dir}/${name}`
    const path = rel ? `${rel}/${name}` : name
    const st = statSync(full)
    if (st.isDirectory()) out.push(...publicFiles(full, path))
    else out.push({ path, bytes: st.size })
  }
  return out
}

export function sourceRecords(): AssetRecord[] {
  return (JSON.parse(readFileSync('tools/assets/sources.json', 'utf8')) as { assets: AssetRecord[] }).assets
}
