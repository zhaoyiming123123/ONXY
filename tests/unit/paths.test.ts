import { describe, expect, it } from 'vitest'
import { isAllowedLaunchTarget, isPathInside } from '../../src/main/core/paths'

describe('isPathInside', () => {
  it('accepts a child path', () => {
    expect(isPathInside('C:\\root\\a.txt', 'C:\\root')).toBe(true)
  })

  it('accepts the root itself', () => {
    expect(isPathInside('C:\\root', 'C:\\root')).toBe(true)
  })

  it('rejects a sibling with a shared prefix', () => {
    expect(isPathInside('C:\\root2\\a.txt', 'C:\\root')).toBe(false)
  })

  it('rejects traversal outside the root', () => {
    expect(isPathInside('C:\\root\\..\\Windows\\a.txt', 'C:\\root')).toBe(false)
  })

  it('compares Windows paths case-insensitively', () => {
    expect(isPathInside('c:\\ROOT\\a.txt', 'C:\\root')).toBe(true)
  })
})

describe('isAllowedLaunchTarget', () => {
  it('allows exe and lnk', () => {
    expect(isAllowedLaunchTarget('C:\\apps\\tool.exe')).toBe(true)
    expect(isAllowedLaunchTarget('C:\\apps\\tool.lnk')).toBe(true)
  })

  it('rejects scripts', () => {
    expect(isAllowedLaunchTarget('C:\\apps\\tool.bat')).toBe(false)
    expect(isAllowedLaunchTarget('C:\\apps\\tool.cmd')).toBe(false)
    expect(isAllowedLaunchTarget('C:\\apps\\tool.ps1')).toBe(false)
    expect(isAllowedLaunchTarget('C:\\apps\\tool.vbs')).toBe(false)
  })
})
