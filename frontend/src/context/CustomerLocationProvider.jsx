import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { CustomerLocationContext } from './customerLocation.context'

const STORAGE_KEY = 'hotel-review-customer-location'
const LOCATION_TTL_MS = 2 * 60 * 60 * 1000

function readCachedLocation() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null')
    if (saved && Date.now() - saved.savedAt < LOCATION_TTL_MS
      && Number.isFinite(saved.longitude) && Number.isFinite(saved.latitude)) return saved
  } catch { /* Invalid or unavailable storage is treated as no cached location. */ }
  return null
}

export function CustomerLocationProvider({ children }) {
  const { pathname } = useLocation()
  const enabled = pathname === '/hotels'
  const [location, setLocation] = useState(() => typeof window === 'undefined' ? null : readCachedLocation())
  const [status, setStatus] = useState(() => location ? 'ready' : 'idle')
  const [error, setError] = useState('')
  const initialRequestStarted = useRef(false)

  const refreshLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setStatus('error')
      setError('This browser does not support location sharing.')
      return
    }
    setStatus('requesting')
    setError('')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const nextLocation = { longitude: coords.longitude, latitude: coords.latitude, savedAt: Date.now() }
        setLocation(nextLocation)
        setStatus('ready')
        try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextLocation)) } catch { /* Current session can still use the location. */ }
      },
      (positionError) => {
        setStatus('error')
        setError(positionError.code === 1 ? 'Location access was denied. Allow it in your browser settings, then refresh.' : 'Unable to get your location. Please try again.')
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }, [])

  useEffect(() => {
    if (!enabled) return undefined
    if (location) {
      const remaining = Math.max(0, LOCATION_TTL_MS - (Date.now() - location.savedAt))
      const timer = window.setTimeout(refreshLocation, remaining)
      return () => window.clearTimeout(timer)
    }
    if (!initialRequestStarted.current) {
      initialRequestStarted.current = true
      refreshLocation()
    }
    return undefined
  }, [enabled, location, refreshLocation])

  const value = useMemo(() => ({ location, status, error, refreshLocation }), [location, status, error, refreshLocation])
  return <CustomerLocationContext.Provider value={value}>{children}</CustomerLocationContext.Provider>
}
