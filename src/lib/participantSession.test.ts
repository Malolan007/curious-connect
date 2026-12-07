import { beforeEach, describe, expect, it } from 'vitest'
import { clearSession, currentSession, loadSession, saveSession } from './participantSession'

const session = { eventId: 'e1', participantId: 'p1', token: 'a'.repeat(48), name: 'Asha', pin: '123456', title: 'Town hall' }

describe('participant session', () => {
  beforeEach(() => { clearSession(); localStorage.clear() })

  it('round-trips through localStorage', () => {
    saveSession(session)
    expect(loadSession()).toEqual(session)
  })
  it('ignores corrupt or incomplete data instead of throwing', () => {
    localStorage.setItem('echo.participant.v1', '{not json')
    expect(loadSession()).toBeNull()
    localStorage.setItem('echo.participant.v1', JSON.stringify({ token: 'short' }))
    expect(loadSession()).toBeNull()
  })
  it('falls back to memory when storage is blocked', () => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = () => { throw new Error('blocked') }
    try {
      saveSession(session)
      expect(currentSession()).toEqual(session)
    } finally { Storage.prototype.setItem = original }
  })
  it('clear removes both copies', () => {
    saveSession(session); clearSession()
    expect(currentSession()).toBeNull()
  })
})
