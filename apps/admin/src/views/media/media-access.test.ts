import { describe, expect, test } from 'bun:test'
import { Claims } from '@silo/shared/claims'
import { MediaAccess } from './media-access'

describe('MediaAccess (D117)', () => {
  test('a move needs create where each item is and where it lands', () => {
    const access = new MediaAccess(['media:/a:create', 'media:/dst/x:create', 'media:/src/x:create'])
    expect(access.canMove([{ folder: '/a/1' }], [], '/a/2')).toBe(true)
    expect(access.canMove([{ folder: '/a/1' }], [], '/b')).toBe(false)
    expect(access.canMove([{ folder: '/b' }], [], '/a')).toBe(false)
    // A folder lands at target/<its name>, not at the target itself.
    expect(access.canMove([], ['/src/x'], '/dst')).toBe(true)
    expect(access.canMove([], ['/src/x'], '/elsewhere')).toBe(false)
  })

  test('New folder is offered where create is held, or for a granted direct child', () => {
    const access = new MediaAccess(['media:/marketing:create', 'media:/deep/er:create'])
    expect(access.canCreateFolderIn('')).toBe(true)
    expect(access.canCreateFolderIn('/marketing')).toBe(true)
    expect(access.canCreateFolderIn('/deep')).toBe(true)
    expect(access.canCreateFolderIn('/other')).toBe(false)
    expect(new MediaAccess([Claims.MediaDelete]).canCreateFolderIn('')).toBe(false)
  })

  test('the library-wide claim covers every folder', () => {
    const access = new MediaAccess([Claims.MediaCreate])
    expect(access.canMove([{ folder: '/x' }], ['/y'], '')).toBe(true)
    expect(access.canCreateFolderIn('/anything')).toBe(true)
  })
})
