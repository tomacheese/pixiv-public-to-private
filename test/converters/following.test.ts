import { describe, expect, it, vi } from 'vitest'
import { FollowingConverter } from '../../src/converters/following'
import { PixivRateLimitExceededError } from '../../src/exceptions'
import { createFakeClient, err, userPage } from '../helpers'

/** Creates an enabled converter backed by a fake client. */
function setup() {
  vi.stubEnv('ENABLE_FOLLOWING_CONVERTER', 'true')
  const { fake, client } = createFakeClient()
  return {
    users: fake.users,
    converter: new FollowingConverter(client, false),
    client,
  }
}

/** Runs the converter, skipping the delay between pages. */
async function run(converter: FollowingConverter) {
  vi.useFakeTimers()
  const result = converter.run()
  await vi.runAllTimersAsync()
  await result
}

describe('FollowingConverter', () => {
  it('is disabled by default', async () => {
    const { fake, client } = createFakeClient()
    await new FollowingConverter(client, false).run()
    expect(fake.users.following).not.toHaveBeenCalled()
  })

  it('drains the public list from offset 0 and converts nothing on a second run', async () => {
    const { users, converter, client } = setup()
    const publicIds = [1, 2, 3, 4, 5]
    users.following.mockImplementation(() =>
      Promise.resolve(userPage(...publicIds.slice(0, 2)))
    )
    users.followAdd.mockImplementation(({ userId }: { userId: number }) => {
      publicIds.splice(publicIds.indexOf(userId), 1)
      return Promise.resolve({ isErr: false, value: {} })
    })

    await run(converter)
    await run(new FollowingConverter(client, false))

    expect(users.following).toHaveBeenCalledWith({
      userId: 1,
      restrict: 'public',
      offset: 0,
    })
    expect(users.followAdd.mock.calls).toEqual(
      [1, 2, 3, 4, 5].map((userId) => [{ userId, restrict: 'private' }])
    )
    expect(
      users.following.mock.calls.every(
        ([params]) => (params as { offset: number }).offset === 0
      )
    ).toBe(true)
    expect(process.exitCode).toBeUndefined()
  })

  it('gives up when the same users come back', async () => {
    const { users, converter } = setup()
    users.following.mockResolvedValue(userPage(1, 2))
    await run(converter)
    expect(users.following).toHaveBeenCalledTimes(2)
    expect(users.followAdd).toHaveBeenCalledTimes(2)
    expect(process.exitCode).toBe(1)
  })

  it('sets exit code 1 when listing fails', async () => {
    const { users, converter } = setup()
    users.following.mockResolvedValue(err({ type: 'network', cause: 'x' }))
    await converter.run()
    expect(users.followAdd).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('sets exit code 1 when a follow update fails', async () => {
    const { users, converter } = setup()
    users.following
      .mockResolvedValueOnce(userPage(1))
      .mockResolvedValue(userPage())
    users.followAdd.mockResolvedValue(
      err({ type: 'api_error', status: 500, body: {} })
    )
    await run(converter)
    expect(process.exitCode).toBe(1)
  })

  it.each(['following', 'followAdd'] as const)(
    'throws on a rate limit from %s',
    async (step) => {
      const { users, converter } = setup()
      users.following.mockResolvedValue(userPage(1))
      users[step].mockResolvedValue(err({ type: 'rate_limit', retryAfter: 0 }))
      await expect(converter.run()).rejects.toThrow(PixivRateLimitExceededError)
    }
  )
})
