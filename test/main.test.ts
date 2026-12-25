import '@book000/node-utils'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeClient, err, ok, userPage } from './helpers'

const of = vi.hoisted(() => vi.fn())

vi.mock('@book000/pixivts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@book000/pixivts')>()),
  PixivClient: { of },
}))

let directory: string
let tokenPath: string
let fake: ReturnType<typeof createFakeClient>['fake']

beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), 'main-test-'))
  tokenPath = path.join(directory, 'token.json')
  writeFileSync(tokenPath, JSON.stringify({ refresh_token: 'old-refresh' }))
  vi.stubEnv('PIXIV_DATA_FILE', tokenPath)
  const created = createFakeClient()
  fake = created.fake
  of.mockReset().mockResolvedValue(created.client)
  vi.resetModules()
})

afterEach(() => {
  rmSync(directory, { recursive: true, force: true })
})

/** `main` is not exported; importing the module runs it. */
const start = () => import('../src/main')

/** Waits until `main` reports a failure. */
const failed = () =>
  vi.waitFor(() => {
    expect(process.exitCode).toBe(1)
  })

describe('main', () => {
  it('persists the rotated refresh token, then runs the enabled converters', async () => {
    await start()
    await vi.waitFor(() => {
      expect(fake.users.bookmarks.novels).toHaveBeenCalled()
    })
    expect(of).toHaveBeenCalledWith('old-refresh')
    expect(JSON.parse(readFileSync(tokenPath, 'utf8'))).toEqual({
      access_token: 'new-access',
      user: { id: 1 },
      refresh_token: 'new-refresh',
    })
    expect(fake.users.bookmarks.illusts).toHaveBeenCalled()
    expect(fake.users.following).not.toHaveBeenCalled()
  })

  it('prefers PIXIV_TOKEN_PATH over PIXIV_DATA_FILE', async () => {
    const legacyPath = path.join(directory, 'legacy.json')
    writeFileSync(legacyPath, JSON.stringify({ refresh_token: 'legacy' }))
    vi.stubEnv('PIXIV_TOKEN_PATH', legacyPath)
    await start()
    await vi.waitFor(() => {
      expect(of).toHaveBeenCalledWith('legacy')
    })
  })

  it.each([
    ['not JSON', '{'],
    ['without refresh_token', '{}'],
    ['with an empty refresh_token', '{"refresh_token":""}'],
  ])('fails without logging in on a token file %s', async (_, content) => {
    writeFileSync(tokenPath, content)
    await start()
    await failed()
    expect(of).not.toHaveBeenCalled()
    expect(readFileSync(tokenPath, 'utf8')).toBe(content)
  })

  it('fails when the token file is missing', async () => {
    rmSync(tokenPath)
    await start()
    await failed()
    expect(of).not.toHaveBeenCalled()
  })

  it('keeps the token file when login fails', async () => {
    of.mockRejectedValue(new Error('HTTP 400'))
    await start()
    await failed()
    expect(readFileSync(tokenPath, 'utf8')).toContain('old-refresh')
  })

  it('runs the next converter after one fails', async () => {
    fake.users.bookmarks.illusts.mockResolvedValue(
      err({ type: 'network', cause: 'x' })
    )
    await start()
    await vi.waitFor(() => {
      expect(fake.users.bookmarks.novels).toHaveBeenCalled()
    })
    expect(process.exitCode).toBe(1)
  })

  it('stops the whole run on a rate limit', async () => {
    fake.users.bookmarks.illusts.mockResolvedValue(
      err({ type: 'rate_limit', retryAfter: 0 })
    )
    await start()
    await failed()
    expect(fake.users.bookmarks.novels).not.toHaveBeenCalled()
  })

  it('keeps the bookmark of a deleted item unless deletion is enabled', async () => {
    fake.users.bookmarks.illusts.mockResolvedValue(
      ok({ illusts: [{ id: 10, title: 't' }], nextUrl: null })
    )
    fake.illusts.bookmarkAdd.mockResolvedValue(
      err({ type: 'api_error', status: 404, body: {} })
    )
    await start()
    await vi.waitFor(() => {
      expect(fake.users.bookmarks.novels).toHaveBeenCalled()
    })
    expect(fake.illusts.bookmarkDelete).not.toHaveBeenCalled()
  })

  it('applies DELETE_BOOKMARK_FOR_DELETED_ITEMS to bookmarks, not followings', async () => {
    vi.stubEnv('DELETE_BOOKMARK_FOR_DELETED_ITEMS', 'true')
    vi.stubEnv('ENABLE_FOLLOWING_CONVERTER', 'true')
    const notFound = err({ type: 'api_error', status: 404, body: {} })
    fake.users.bookmarks.novels.mockResolvedValue(
      ok({ novels: [{ id: 20, title: 'n' }], nextUrl: null })
    )
    fake.novels.bookmarkAdd.mockResolvedValue(notFound)
    fake.users.following
      .mockResolvedValueOnce(userPage(30))
      .mockResolvedValue(userPage())
    fake.users.followAdd.mockResolvedValue(notFound)
    fake.users.bookmarks.illusts.mockResolvedValue(
      ok({ illusts: [{ id: 10, title: 't' }], nextUrl: null })
    )
    fake.illusts.bookmarkAdd.mockResolvedValue(
      err({ type: 'api_error', status: 404, body: {} })
    )
    await start()
    await vi.waitFor(() => {
      expect(fake.users.followAdd).toHaveBeenCalled()
    })
    expect(fake.illusts.bookmarkDelete).toHaveBeenCalledWith({ illustId: 10 })
    expect(fake.novels.bookmarkDelete).toHaveBeenCalledWith({ novelId: 20 })
    expect(fake.users.followDelete).not.toHaveBeenCalled()
  })
})
