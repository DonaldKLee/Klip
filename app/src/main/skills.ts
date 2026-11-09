/** Finds the user's skills for each agent CLI on disk (see shared/skills.ts). Reads front matter only. */
import { closeSync, openSync, readSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { BackendId } from '@shared/ipc'
import { MAX_SKILLS, SKILL_DIRS, parseSkill, type SkillInfo } from '@shared/skills'

/** Enough for any front matter; a skill's body is never read. */
const HEAD_BYTES = 8192

function head(path: string): string | null {
  let fd: number | null = null
  try {
    if (!statSync(path).isFile()) return null
    fd = openSync(path, 'r')
    const buf = Buffer.alloc(HEAD_BYTES)
    const n = readSync(fd, buf, 0, HEAD_BYTES, 0)
    return buf.subarray(0, n).toString('utf8')
  } catch {
    return null
  } finally {
    if (fd !== null) closeSync(fd)
  }
}

function subdirs(dir: string): string[] {
  try {
    // statSync follows symlinks, which the CLIs allow for skill folders.
    return readdirSync(dir).filter((n) => !n.startsWith('.') && statSafe(join(dir, n)))
  } catch {
    return []
  }
}

function statSafe(p: string): boolean {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

/** A pattern from SKILL_DIRS, where a `*` segment means "each folder in here". */
function roots(home: string, pattern: string): string[] {
  let dirs = [home]
  for (const part of pattern.split('/')) dirs = part === '*' ? dirs.flatMap((d) => subdirs(d).map((n) => join(d, n))) : dirs.map((d) => join(d, part))
  return dirs.filter(statSafe)
}

export function findSkills(agent: BackendId, home = homedir()): SkillInfo[] {
  const seen = new Map<string, SkillInfo>()
  for (const pattern of SKILL_DIRS[agent]) {
    for (const root of roots(home, pattern)) {
      for (const folder of subdirs(root)) {
        if (seen.size >= MAX_SKILLS) break
        const text = head(join(root, folder, 'SKILL.md'))
        const skill = text === null ? null : parseSkill(text, folder)
        // The first one found wins, as in the CLIs: the user's own folder before synced copies.
        if (skill && !seen.has(skill.name)) seen.set(skill.name, skill)
      }
    }
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
}
