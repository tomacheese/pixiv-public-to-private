import { afterEach, beforeEach, vi } from 'vitest'

/** Every environment variable read by the code under test. */
const ENV_NAMES = [
  'PIXIV_TOKEN_PATH',
  'PIXIV_DATA_FILE',
  'DELETE_BOOKMARK_FOR_DELETED_ITEMS',
  'ENABLE_ILLUST_BOOKMARKS_CONVERTER',
  'ENABLE_NOVEL_BOOKMARKS_CONVERTER',
  'ENABLE_FOLLOWING_CONVERTER',
]

beforeEach(() => {
  for (const name of ENV_NAMES) vi.stubEnv(name, undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
  process.exitCode = undefined
})
