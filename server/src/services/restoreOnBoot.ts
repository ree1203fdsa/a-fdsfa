import { copyFileSync, existsSync, readFileSync, rmSync, mkdirSync } from 'node:fs'
import path from 'node:path'

/**
 * 백업으로 되돌리기: the admin center writes data/restore.json and the server restarts.
 * This runs before the database is opened: the current file is kept as a safety copy, then the chosen backup is put in place.
 */
const DATA = path.resolve(import.meta.dirname, '../../data')
const MARKER = path.join(DATA, 'restore.json')
const DB = path.join(DATA, 'colorwars.db')

if (existsSync(MARKER)) {
  try {
    const { file } = JSON.parse(readFileSync(MARKER, 'utf8')) as { file: string }
    const src = path.join(DATA, 'backups', path.basename(file))
    if (existsSync(src)) {
      mkdirSync(path.join(DATA, 'backups'), { recursive: true })
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)
      if (existsSync(DB)) copyFileSync(DB, path.join(DATA, 'backups', `before-restore-${stamp}.db`))
      for (const ext of ['-wal', '-shm']) rmSync(DB + ext, { force: true })
      copyFileSync(src, DB)
      console.log(`[restore] restored ${path.basename(src)}`)
    }
  } catch (e) {
    console.error('[restore] failed', e)
  }
  rmSync(MARKER, { force: true })
}
