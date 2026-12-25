import { describe, expect, it, vi } from 'vitest'
import {
  BaseConverter,
  ConvertResult,
  FetchPageResult,
} from '../../src/converters/base'
import { PixivRateLimitExceededError } from '../../src/exceptions'
import { createFakeClient } from '../helpers'

class TestConverter extends BaseConverter<number> {
  protected readonly itemTypeName = 'ILLUST_BOOKMARKS'
  protected readonly isDefaultEnabled = true

  readonly fetch =
    vi.fn<(maxId?: number) => Promise<FetchPageResult<number> | null>>()

  readonly convert = vi
    .fn<(item: number) => Promise<ConvertResult>>()
    .mockResolvedValue({ status: 200, data: {} })

  readonly remove = vi.fn<(item: number) => Promise<void>>()

  protected fetchPage(maxId?: number) {
    return this.fetch(maxId)
  }

  protected describe(item: number) {
    return `item ${item}`
  }

  protected getId(item: number) {
    return item
  }

  protected toPrivate(item: number) {
    return this.convert(item)
  }

  protected removeForDeletedItem(item: number) {
    return this.remove(item)
  }
}

/** Creates a converter whose list is empty by default. */
function create(isDelete = false) {
  const converter = new TestConverter(createFakeClient().client, isDelete)
  converter.fetch.mockResolvedValue({ items: [] })
  return converter
}

describe('BaseConverter.run', () => {
  it('follows the cursor to the last page, waiting 1 second between pages', async () => {
    vi.useFakeTimers()
    const converter = create()
    converter.fetch
      .mockResolvedValueOnce({ items: [1], nextMaxId: 100 })
      .mockResolvedValueOnce({ items: [2] })

    const run = converter.run()
    await vi.advanceTimersByTimeAsync(999)
    expect(converter.fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await run

    expect(converter.fetch.mock.calls).toEqual([[undefined], [100]])
    expect(converter.convert.mock.calls).toEqual([[1], [2]])
    expect(process.exitCode).toBeUndefined()
  })

  it('converts nothing for an empty page', async () => {
    const converter = create()
    await converter.run()
    expect(converter.convert).not.toHaveBeenCalled()
    expect(process.exitCode).toBeUndefined()
  })

  it.each([
    ['a failed page fetch', null],
    ['an invalid cursor', { items: [], nextMaxId: NaN }],
  ])('stops with exit code 1 on %s', async (_, page) => {
    const converter = create()
    converter.fetch.mockResolvedValue(page)
    await converter.run()
    expect(converter.fetch).toHaveBeenCalledTimes(1)
    expect(process.exitCode).toBe(1)
  })

  it('sets exit code 1 on a failed item and continues with the next', async () => {
    const converter = create()
    converter.fetch.mockResolvedValue({ items: [1, 2] })
    converter.convert.mockResolvedValueOnce({ status: 500, data: {} })
    await converter.run()
    expect(converter.convert).toHaveBeenCalledTimes(2)
    expect(process.exitCode).toBe(1)
  })

  it.each([
    [true, [[1]]],
    [false, []],
  ])(
    'removes a deleted (404) item only when enabled: %s',
    async (isDelete, calls) => {
      const converter = create(isDelete)
      converter.fetch.mockResolvedValue({ items: [1] })
      converter.convert.mockResolvedValue({ status: 404, data: {} })
      await converter.run()
      expect(converter.remove.mock.calls).toEqual(calls)
    }
  )

  it('re-throws a rate limit error', async () => {
    const converter = create()
    converter.fetch.mockRejectedValue(new PixivRateLimitExceededError('limit'))
    await expect(converter.run()).rejects.toThrow(PixivRateLimitExceededError)
  })

  it('swallows any other error and sets exit code 1', async () => {
    const converter = create()
    converter.fetch.mockRejectedValue(new Error('boom'))
    await expect(converter.run()).resolves.toBeUndefined()
    expect(process.exitCode).toBe(1)
  })

  it.each([
    ['false', 0],
    ['anything', 0],
    ['TRUE', 1],
    ['1', 1],
    ['yes', 1],
    ['', 1],
  ])('reads the enable variable %j', async (value, fetches) => {
    vi.stubEnv('ENABLE_ILLUST_BOOKMARKS_CONVERTER', value)
    const converter = create()
    await converter.run()
    expect(converter.fetch).toHaveBeenCalledTimes(fetches)
  })
})
