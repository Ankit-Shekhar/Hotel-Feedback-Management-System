import { useMemo, useState } from 'react'
import { AuthContext } from './auth.context'
import { ADMIN_TOKEN_KEY, MANAGER_TOKEN_KEY, STAFF_TOKEN_KEY } from '../utils/constants'

function readStoredToken() {
  if (typeof window === 'undefined') {
    return null
  }

  return window.localStorage.getItem(ADMIN_TOKEN_KEY)
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => readStoredToken())
  const [managerToken, setManagerToken] = useState(() => typeof window === 'undefined' ? null : window.localStorage.getItem(MANAGER_TOKEN_KEY))
  const [staffToken, setStaffToken] = useState(() => typeof window === 'undefined' ? null : window.localStorage.getItem(STAFF_TOKEN_KEY))

  const value = useMemo(
    () => ({
      token,
      isAuthenticated: Boolean(token),
      login: (nextToken) => {
        setToken(nextToken)
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(ADMIN_TOKEN_KEY, nextToken)
        }
      },
      logout: () => {
        setToken(null)
        if (typeof window !== 'undefined') {
          window.localStorage.removeItem(ADMIN_TOKEN_KEY)
        }
      },
      managerToken,
      isManagerAuthenticated: Boolean(managerToken),
      managerLogin: (nextToken) => {
        setManagerToken(nextToken)
        if (typeof window !== 'undefined') window.localStorage.setItem(MANAGER_TOKEN_KEY, nextToken)
      },
      managerLogout: () => {
        setManagerToken(null)
        if (typeof window !== 'undefined') window.localStorage.removeItem(MANAGER_TOKEN_KEY)
      },
      staffToken,
      isStaffAuthenticated: Boolean(staffToken),
      staffLogin: (nextToken) => {
        setStaffToken(nextToken)
        if (typeof window !== 'undefined') window.localStorage.setItem(STAFF_TOKEN_KEY, nextToken)
      },
      staffLogout: () => {
        setStaffToken(null)
        if (typeof window !== 'undefined') window.localStorage.removeItem(STAFF_TOKEN_KEY)
      },
    }),
    [managerToken, staffToken, token],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

