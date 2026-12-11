// Pure asset-record rules (realism upgrade, Stage 1): every file under public/models and public/textures must have
// a source record (tools/assets/sources.json), every licence must be one the game may use, and the files the
// realism upgrade adds must stay inside its size budget (Tim's rule 6). No DOM, no Three, no I/O: the tests read the
// files and pass them in. Tests in credits.test.ts and assets-budget.test.ts.

export interface AssetRecord {
  id: string
  name: string
  author: string
  source: string
  url: string
  license: string
  fetched: string
  aiAssisted: boolean
  /** 'existing' = in the game before the realism upgrade (not in its budget) */
  stage?: string
  /** served paths, relative to public/ */
  files: string[]
}

export interface AssetFile {
  /** served path, relative to public/ */
  path: string
  bytes: number
}

/** Tim's rule 6 for the whole realism job. */
export const ASSET_BUDGET = {
  /** all new files together */
  totalNewBytes: 12 * 1024 * 1024,
  /** any one new file */
  fileBytes: 1.5 * 1024 * 1024,
  /** new files allowed past fileBytes, each with the reason told to Tim */
  oversize: {} as Record<string, string>,
}

/** Licences the game may ship. CC-BY needs an author and a page (it is credited on the Credits screen). */
export const LICENSES_OK = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-3.0', 'PROJECT-OWN-UNVERIFIED']

/** Folders whose files need a source record. Licence text files are notes, not assets. */
export function needsRecord(path: string): boolean {
  return /^(models|textures|fx)\//.test(path) && !/\.(txt|md)$/i.test(path)
}

/** Files with no source record. */
export function uncredited(files: string[], records: AssetRecord[]): string[] {
  const known = new Set(records.flatMap((r) => r.files))
  return files.filter((f) => needsRecord(f) && !known.has(f)).sort()
}

/** Record files that no longer exist (stale entries). */
export function missingFiles(files: string[], records: AssetRecord[]): string[] {
  const have = new Set(files)
  return records.flatMap((r) => r.files.filter((f) => !have.has(f))).sort()
}

/** Licence problems: forbidden or unknown licences, and CC-BY records without an author or page. */
export function licenceProblems(records: AssetRecord[]): string[] {
  const out: string[] = []
  for (const r of records) {
    if (!LICENSES_OK.includes(r.license)) out.push(`${r.id}: licence ${r.license || '(none)'} is not allowed`)
    if (/NC|ND/.test(r.license)) out.push(`${r.id}: non-commercial / no-derivatives licences are never allowed`)
    if (r.license.startsWith('CC-BY') && (!r.author || !/^https:\/\//.test(r.url))) out.push(`${r.id}: CC BY needs an author and a page`)
    if (!r.source || !r.name || !r.fetched) out.push(`${r.id}: name, source and date fetched are required`)
  }
  return out
}

/** Files the realism upgrade added: in a record whose stage is not 'existing'. */
export function newFiles(files: AssetFile[], records: AssetRecord[]): AssetFile[] {
  const fresh = new Set(records.filter((r) => r.stage !== 'existing').flatMap((r) => r.files))
  // a file shared with an existing record (a rebuilt captain) stays existing
  for (const r of records) if (r.stage === 'existing') for (const f of r.files) fresh.delete(f)
  return files.filter((f) => fresh.has(f.path))
}

/** Budget problems for the new files (empty = inside the budget). */
export function budgetProblems(files: AssetFile[], records: AssetRecord[], budget = ASSET_BUDGET): string[] {
  const fresh = newFiles(files, records)
  const out: string[] = []
  let total = 0
  for (const f of fresh) {
    total += f.bytes
    if (f.bytes > budget.fileBytes && !budget.oversize[f.path]) out.push(`${f.path}: ${(f.bytes / 1048576).toFixed(2)} MB is over ${(budget.fileBytes / 1048576).toFixed(1)} MB a file`)
  }
  if (total > budget.totalNewBytes) out.push(`new files total ${(total / 1048576).toFixed(2)} MB, over ${(budget.totalNewBytes / 1048576).toFixed(0)} MB`)
  return out
}

/** Bytes of new files, for the progress notes. */
export function newBytes(files: AssetFile[], records: AssetRecord[]): number {
  return newFiles(files, records).reduce((s, f) => s + f.bytes, 0)
}
