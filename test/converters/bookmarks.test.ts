import { describe, expect, it, vi } from 'vitest'
import { IllustBookmarksConverter } from '../../src/converters/illust-bookmarks'
import { NovelBookmarksConverter } from '../../src/converters/novel-bookmarks'
import { PixivRateLimitExceededError } from '../../src/exceptions'
import { createFakeClient, err, ok } from '../helpers'

describe.each([
  {
    Converter: IllustBookmarksConverter,
    kind: 'illusts',
    idKey: 'illustId',
  } as const,
  {
    Converter: NovelBookmarksConverter,
    kind: 'novels',
    idKey: 'novelId',
  } as const,
])('$Converter.name', ({ Converter, kind, idKey }) => {
  /** Creates the converter with one public bookmark. */
  function setup(isDelete = false) {
    const { fake, client } = createFakeClient()
    const list = fake.users.bookmarks[kind]
    list.mockResolvedValue(
      ok({ [kind]: [{ id: 10, title: 't' }], nextUrl: null })
    )
    return { list, api: fake[kind], converter: new Converter(client, isDelete) }
  }

  it('lists public bookmarks only and re-adds each one as private', async () => {
    const { list, api, converter } = setup()
    await converter.run()
    expect(list.mock.calls).toEqual([
      [{ userId: 1, restrict: 'public', maxBookmarkId: undefined }],
    ])
    expect(api.bookmarkAdd.mock.calls).toEqual([
      [{ [idKey]: 10, restrict: 'private' }],
    ])
    expect(api.bookmarkDelete).not.toHaveBeenCalled()
    expect(process.exitCode).toBeUndefined()
  })

  it('requests the next page with the cursor from nextUrl', async () => {
    vi.useFakeTimers()
    const { list, converter } = setup()
    list.mockResolvedValueOnce(
      ok({
        [kind]: [],
        nextUrl: 'https://app-api.pixiv.net/v1/x?max_bookmark_id=99',
      })
    )
    const run = converter.run()
    await vi.runAllTimersAsync()
    await run
    expect(list).toHaveBeenCalledTimes(2)
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({ maxBookmarkId: 99 })
    )
  })

  it('sets exit code 1 and converts nothing when listing fails', async () => {
    const { list, api, converter } = setup()
    list.mockResolvedValue(err({ type: 'api_error', status: 500, body: {} }))
    await converter.run()
    expect(api.bookmarkAdd).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('sets exit code 1 when adding fails without an HTTP status', async () => {
    const { api, converter } = setup()
    api.bookmarkAdd.mockResolvedValue(err({ type: 'network', cause: 'x' }))
    await converter.run()
    expect(process.exitCode).toBe(1)
  })

  it('deletes the bookmark of a deleted item when enabled', async () => {
    const { api, converter } = setup(true)
    api.bookmarkAdd.mockResolvedValue(
      err({ type: 'api_error', status: 404, body: {} })
    )
    await converter.run()
    expect(api.bookmarkDelete.mock.calls).toEqual([[{ [idKey]: 10 }]])
    expect(process.exitCode).toBeUndefined()
  })

  it('sets exit code 1 when that deletion fails', async () => {
    const { api, converter } = setup(true)
    api.bookmarkAdd.mockResolvedValue(
      err({ type: 'api_error', status: 404, body: {} })
    )
    api.bookmarkDelete.mockResolvedValue(
      err({ type: 'api_error', status: 500, body: {} })
    )
    await converter.run()
    expect(process.exitCode).toBe(1)
  })

  it.each(['list', 'bookmarkAdd', 'bookmarkDelete'] as const)(
    'throws on a rate limit from %s',
    async (step) => {
      const { list, api, converter } = setup(true)
      api.bookmarkAdd.mockResolvedValue(
        err({ type: 'api_error', status: 404, body: {} })
      )
      const target = step === 'list' ? list : api[step]
      target.mockResolvedValue(err({ type: 'rate_limit', retryAfter: 0 }))
      await expect(converter.run()).rejects.toThrow(PixivRateLimitExceededError)
    }
  )
})
