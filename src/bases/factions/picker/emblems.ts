import { crestSvg } from '../../../art/faction-crests.ts'
import type { FactionId } from '../../core/index.ts'

export function emblemSvg(f: FactionId): string {
  return crestSvg(f)
}
