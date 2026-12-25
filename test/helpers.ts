import type { PixivClient } from '@book000/pixivts'
import { vi } from 'vitest'

/** Successful pixivts result. */
export const ok = (value: unknown = {}) => ({ isErr: false, value })

/** Failed pixivts result. */
export const err = (error: Record<string, unknown>) => ({ isErr: true, error })

/** A page of the public following list. */
export const userPage = (...ids: number[]) =>
  ok({ userPreviews: ids.map((id) => ({ user: { id, name: `user${id}` } })) })

/** A fake pixiv client exposing only what the app calls. Lists are empty by default. */
export function createFakeClient() {
  const fake = {
    userId: 1,
    getAccessToken: () => 'new-access',
    getRefreshToken: () => 'new-refresh',
    users: {
      bookmarks: {
        illusts: vi.fn().mockResolvedValue(ok({ illusts: [], nextUrl: null })),
        novels: vi.fn().mockResolvedValue(ok({ novels: [], nextUrl: null })),
      },
      following: vi.fn().mockResolvedValue(userPage()),
      followAdd: vi.fn().mockResolvedValue(ok()),
      followDelete: vi.fn().mockResolvedValue(ok()),
    },
    illusts: {
      bookmarkAdd: vi.fn().mockResolvedValue(ok()),
      bookmarkDelete: vi.fn().mockResolvedValue(ok()),
    },
    novels: {
      bookmarkAdd: vi.fn().mockResolvedValue(ok()),
      bookmarkDelete: vi.fn().mockResolvedValue(ok()),
    },
  }
  return { fake, client: fake as unknown as PixivClient }
}
