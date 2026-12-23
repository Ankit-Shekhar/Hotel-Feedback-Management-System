import { useEffect, useState } from 'react'
import { Card, InputField, LuxuryButton } from '../../components/ui'
import Container from '../../components/layout/Container'
import { useToast } from '../../context/useToast'
import { useAuth } from '../../context/useAuth'
import { addManagerHotelPhotos, deleteManagerHotelPhoto, getManagerHotel, getManagerSession, loginManager, logoutManager, registerManager, registerManagerHotel, reorderManagerHotelPhotos, replaceManagerHotelPhoto, updateManagerHotel } from '../../services'
import ManagerDashboard from './ManagerDashboard'
import HotelPhotoGallery from './HotelPhotoGallery'

const emptyHotel = { name: '', city: '', state: '', address: '' }

const photoActionError = (error, action) => {
  if (error?.response?.data?.message) return error.response.data.message
  if (error?.response?.status === 404) return `The backend does not recognize the ${action} request. Restart the local backend or deploy the latest backend routes.`
  if (error?.response?.status) return `${action} failed with HTTP ${error.response.status}.`
  return error?.message || `Unable to ${action}. Check the backend connection and try again.`
}

function ManagerPortal() {
  const { managerToken, isManagerAuthenticated, managerLogin, managerLogout } = useAuth()
  const { showToast } = useToast()
  const [mode, setMode] = useState('login')
  const [credentials, setCredentials] = useState({ username: '', password: '' })
  const [manager, setManager] = useState(null)
  const [hotel, setHotel] = useState(null)
  const [hotelForm, setHotelForm] = useState(emptyHotel)
  const [location, setLocation] = useState(null)
  const [photos, setPhotos] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [editingHotel, setEditingHotel] = useState(false)
  const galleryPhotos = hotel?.photos?.length
    ? hotel.photos
    : hotel?.photoUrl
      ? [{ _id: null, url: hotel.photoUrl, publicId: hotel.photoPublicId }]
      : []

  useEffect(() => {
    if (!isManagerAuthenticated) return
    let active = true
    const load = async () => {
      try {
        const currentManager = await getManagerSession()
        if (!active) return
        setManager(currentManager)
        if (currentManager?.hotelId) {
          const currentHotel = await getManagerHotel()
          if (active) {
            setHotel(currentHotel)
            setHotelForm({ name: currentHotel.name || '', city: currentHotel.city || '', state: currentHotel.state || '', address: currentHotel.address || '' })
            const [longitude, latitude] = currentHotel.location?.coordinates || []
            if (Number.isFinite(longitude) && Number.isFinite(latitude)) setLocation({ longitude, latitude })
          }
        }
      } catch (err) {
        if (active) {
          managerLogout()
          setError(err?.response?.data?.message || 'Your manager session expired. Please sign in again.')
        }
      }
    }
    load()
    return () => { active = false }
  }, [isManagerAuthenticated, managerLogout, managerToken])

  const captureLocation = () => {
    if (!navigator.geolocation) return setError('This browser does not support location sharing.')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocation({ longitude: coords.longitude, latitude: coords.latitude })
        setError('')
        showToast({ title: 'Premises location captured', message: 'The hotel location will be saved with these coordinates.', variant: 'success' })
      },
      () => setError('Location permission is required. Please allow access while at the hotel premises.'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }

  const handlePhotosChange = (event) => {
    const selected = Array.from(event.target.files || [])
    if (selected.length > 10 || (hotel && galleryPhotos.length + selected.length > 10)) {
      setError(hotel ? `The gallery can contain 10 photos total. You can add ${Math.max(0, 10 - galleryPhotos.length)} more.` : 'Choose no more than 10 photos.')
      event.target.value = ''
      setPhotos([])
      return
    }
    setPhotos(selected)
    setError('')
  }

  const handleAuth = async (event) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const result = mode === 'register' ? await registerManager(credentials) : await loginManager(credentials)
      managerLogin(result.token)
      setManager(result.manager)
      showToast({ title: mode === 'register' ? 'Manager account created' : 'Signed in', message: 'Continue to register or manage your hotel.', variant: 'success' })
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to complete manager sign in.')
    } finally {
      setLoading(false)
    }
  }

  const handleHotelSubmit = async (event) => {
    event.preventDefault()
    if (!location) return setError('Capture the hotel location while at the premises before saving.')
    setLoading(true)
    setError('')
    try {
      if (hotel) {
        const updated = await updateManagerHotel({ ...hotelForm, ...location })
        setHotel(updated)
        showToast({ title: 'Hotel updated', message: 'Hotel details and location were saved.', variant: 'success' })
      } else {
        if (photos.length < 1 || photos.length > 10) return setError('Choose between 1 and 10 hotel photos before registering.')
        const payload = new FormData()
        Object.entries({ ...hotelForm, ...location }).forEach(([key, value]) => payload.append(key, value))
        photos.forEach((file) => payload.append('photos', file))
        const created = await registerManagerHotel(payload)
        setHotel(created)
        setPhotos([])
        setManager((current) => ({ ...current, hotelId: created._id }))
        showToast({ title: 'Hotel registered', message: 'Your hotel account is ready.', variant: 'success' })
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to save hotel details.')
    } finally {
      setLoading(false)
    }
  }

  const handleAddPhotos = async () => {
    if (photos.length < 1) return setError('Choose at least one photo to add.')
    if (galleryPhotos.length + photos.length > 10) return setError(`You can add only ${10 - galleryPhotos.length} more photo(s).`)
    setLoading(true)
    setError('')
    try {
      const payload = new FormData()
      photos.forEach((file) => payload.append('photos', file))
      const updated = await addManagerHotelPhotos(payload)
      setHotel(updated)
      setPhotos([])
      showToast({ title: 'Photos added', message: 'Your hotel gallery has been updated.', variant: 'success' })
    } catch (err) {
      setError(photoActionError(err, 'add hotel photos'))
    } finally { setLoading(false) }
  }

  const handleReplacePhoto = async (photoId, file) => {
    if (!file || !photoId) return
    setLoading(true)
    setError('')
    try {
      const payload = new FormData()
      payload.append('photo', file)
      setHotel(await replaceManagerHotelPhoto(photoId, payload))
      showToast({ title: 'Photo replaced', message: 'The selected gallery photo was updated.', variant: 'success' })
    } catch (err) {
      setError(photoActionError(err, 'replace this photo'))
    } finally { setLoading(false) }
  }

  const handleDeletePhoto = async (photoId) => {
    if (!photoId) return setError('Refresh the manager page before editing this legacy photo.')
    setLoading(true)
    setError('')
    try {
      setHotel(await deleteManagerHotelPhoto(photoId))
      showToast({ title: 'Photo removed', message: 'The hotel gallery and thumbnail were updated.', variant: 'success' })
    } catch (err) {
      setError(photoActionError(err, 'remove this photo'))
    } finally { setLoading(false) }
  }

  const handlePhotoReorder = async (sourcePhotoId, targetPhotoId) => {
    if (!sourcePhotoId || !targetPhotoId || sourcePhotoId === targetPhotoId) return
    const reordered = [...galleryPhotos]
    const sourceIndex = reordered.findIndex((photo) => photo._id === sourcePhotoId)
    const targetIndex = reordered.findIndex((photo) => photo._id === targetPhotoId)
    if (sourceIndex < 0 || targetIndex < 0 || reordered.some((photo) => !photo._id)) return
    const [moved] = reordered.splice(sourceIndex, 1)
    reordered.splice(targetIndex, 0, moved)
    setHotel((current) => ({ ...current, photos: reordered, photoUrl: reordered[0]?.url || '', photoPublicId: reordered[0]?.publicId || '' }))
    setLoading(true)
    setError('')
    try {
      const updated = await reorderManagerHotelPhotos(reordered.map((photo) => photo._id))
      setHotel(updated)
    } catch (err) {
      setError(photoActionError(err, 'save the gallery order'))
      try { setHotel(await getManagerHotel()) } catch { /* Keep the local order visible if refreshing fails. */ }
    } finally { setLoading(false) }
  }

  const handleLogout = async () => {
    try { await logoutManager() } catch { /* Clear local session even if the network is unavailable. */ }
    managerLogout()
    setManager(null)
    setHotel(null)
  }

  return (
    <main className="min-h-[calc(100vh-132px)] bg-primary text-ivory">
      <Container className="py-10 sm:py-14">
        <Card className="mx-auto max-w-3xl border border-gold/20 bg-secondary/95 p-6 sm:p-8">
          <p className="text-xs uppercase tracking-[0.3em] text-goldSoft">Hotel manager</p>
          <h1 className="mt-3 text-3xl font-semibold">{isManagerAuthenticated ? (hotel ? 'Manage your hotel' : 'Register your hotel') : 'Manager access'}</h1>
          <p className="mt-2 text-sm leading-6 text-ivory/65">Create a manager account, register your hotel from its premises, and keep its location current.</p>

          {!isManagerAuthenticated ? (
            <form onSubmit={handleAuth} className="mt-6 space-y-4">
              <div className="flex gap-2">
                {['login', 'register'].map((item) => <LuxuryButton key={item} type="button" onClick={() => setMode(item)} className={mode === item ? '' : 'border border-gold/30 bg-transparent text-gold'}>{item === 'login' ? 'Sign in' : 'Create account'}</LuxuryButton>)}
              </div>
              <InputField label="Manager username" autoComplete="username" value={credentials.username} onChange={(event) => setCredentials((current) => ({ ...current, username: event.target.value }))} required />
              <InputField label="Password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={credentials.password} onChange={(event) => setCredentials((current) => ({ ...current, password: event.target.value }))} required />
              {mode === 'register' ? <p className="text-xs text-ivory/55">Choose a password with at least 10 characters.</p> : null}
              <LuxuryButton type="submit" disabled={loading}>{loading ? 'Please wait...' : mode === 'register' ? 'Create manager account' : 'Sign in'}</LuxuryButton>
            </form>
          ) : hotel && !editingHotel ? (
            <ManagerDashboard onEditHotel={() => setEditingHotel(true)} />
          ) : (
            <form onSubmit={handleHotelSubmit} className="mt-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <InputField label="Hotel name" value={hotelForm.name} onChange={(event) => setHotelForm((current) => ({ ...current, name: event.target.value }))} required />
                <InputField label="City" value={hotelForm.city} onChange={(event) => setHotelForm((current) => ({ ...current, city: event.target.value }))} required />
                <InputField label="State" value={hotelForm.state} onChange={(event) => setHotelForm((current) => ({ ...current, state: event.target.value }))} required />
                <InputField label="Exact street address" value={hotelForm.address} onChange={(event) => setHotelForm((current) => ({ ...current, address: event.target.value }))} required />
              </div>
              {!hotel ? <label className="block space-y-2 text-sm text-ivory/80">Hotel photos (at least 1; up to 10)<input type="file" accept="image/*" multiple onChange={handlePhotosChange} required className="block w-full rounded-xl border border-white/10 p-3" /></label> : null}
              {hotel ? <HotelPhotoGallery hotel={hotel} photos={galleryPhotos} loading={loading} selectedFiles={photos} onFilesChange={handlePhotosChange} onAddPhotos={handleAddPhotos} onReplacePhoto={handleReplacePhoto} onDeletePhoto={handleDeletePhoto} onDragReorder={handlePhotoReorder} /> : null}
              <div className="rounded-2xl border border-white/10 bg-primary/45 p-4">
                <p className="text-sm">{location ? `Captured: ${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}` : 'Capture your location while you are at the hotel premises.'}</p>
                <LuxuryButton type="button" className="mt-3 border border-gold/30 bg-transparent text-gold" onClick={captureLocation}>Get current hotel location</LuxuryButton>
              </div>
              {error ? <p role="alert" className="rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-100">{error}</p> : null}
              <div className="flex flex-wrap gap-3">
                <LuxuryButton type="submit" disabled={loading}>{loading ? 'Saving...' : hotel ? 'Save hotel details' : 'Register hotel'}</LuxuryButton>
                {hotel ? <LuxuryButton type="button" className="border border-white/15 bg-transparent text-ivory/75" onClick={() => setEditingHotel(false)}>Back to dashboard</LuxuryButton> : null}
                <LuxuryButton type="button" className="border border-gold/30 bg-transparent text-gold" onClick={handleLogout}>Sign out</LuxuryButton>
              </div>
            </form>
          )}
          {!isManagerAuthenticated && error ? <p role="alert" className="mt-4 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-100">{error}</p> : null}
        </Card>
      </Container>
    </main>
  )
}

export default ManagerPortal
