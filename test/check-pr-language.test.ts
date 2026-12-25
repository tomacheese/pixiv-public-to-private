import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const script = path.resolve('scripts/check-pr-language.mjs')

/** Runs the script and returns its exit status. */
function check(title: string, body: string) {
  return spawnSync(process.execPath, [script], {
    env: { PR_TITLE: title, PR_BODY: body },
  }).status
}

describe('check-pr-language', () => {
  it.each([
    ['an English title and body', 'fix: a bug', 'Fixes a bug.', 0],
    ['a title at the 80% threshold', 'ああああa', '', 1],
    ['a title below the threshold', 'あああaa', '', 0],
    ['a Japanese body', 'fix: a bug', 'バグを修正する', 1],
    ['a blank body', 'fix: a bug', '  \n', 0],
  ])('judges %s', (_, title, body, status) => {
    expect(check(title, body)).toBe(status)
  })
})
