import { useEffect, useMemo, useState } from 'react'
import { motion as Motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { Card, InputField, LuxuryButton } from '../../components/ui'
import { DashboardChart, SkeletonBlock } from '../../components/common'
import { Sidebar, Container } from '../../components/layout'
import { useToast } from '../../context/useToast'
import { addHotel, deleteHotel, getDashboardStats, getHotelAnalytics, getHotels, getRecentFeedbacks, updateHotel } from '../../services'
import { fadeInUp, hoverLift } from '../../utils/motion'

function DashboardPage() {
  const { showToast } = useToast()
  const [stats, setStats] = useState(null)
  const [recentFeedbacks, setRecentFeedbacks] = useState([])
  const [recentFeedbackPagination, setRecentFeedbackPagination] = useState(null)
  const [recentFeedbackLoading, setRecentFeedbackLoading] = useState(false)
  const [hotels, setHotels] = useState([])
  const [loading, setLoading] = useState(true)
  const [addingHotel, setAddingHotel] = useState(false)
  const [error, setError] = useState('')
  const [hotelForm, setHotelForm] = useState({
    name: '',
    city: '',
    state: '',
    address: '',
    longitude: '',
    latitude: '',
  })
  const [hotelPhoto, setHotelPhoto] = useState(null)
  const [hotelPhotoPreview, setHotelPhotoPreview] = useState('')
  const [editHotelId, setEditHotelId] = useState('')
  const [editForm, setEditForm] = useState({ name: '', city: '', state: '', address: '', longitude: '', latitude: '' })
  const [updatingHotel, setUpdatingHotel] = useState(false)
  const [selectedHotelId, setSelectedHotelId] = useState('')
  const [selectedHotelAnalytics, setSelectedHotelAnalytics] = useState(null)
  const [reviewsLoading, setReviewsLoading] = useState(false)
  const [hotelDeletingId, setHotelDeletingId] = useState('')

  useEffect(() => {
    let active = true

    const loadDashboard = async () => {
      const loadStart = Date.now()

      try {
        setLoading(true)
        setError('')

        const [statsResult, recentResult, hotelsResult] = await Promise.all([
          getDashboardStats(),
          getRecentFeedbacks({ page: 1, limit: 5 }),
          getHotels(),
        ])

        if (active) {
          setStats(statsResult)
          setRecentFeedbacks(recentResult.feedbacks || [])
          setRecentFeedbackPagination(recentResult.pagination || null)
          setHotels(hotelsResult)
        }
      } catch (err) {
        if (active) {
          const message = err?.response?.data?.message || 'Unable to load dashboard data.'
          setError(message)
          showToast({ title: 'Dashboard load failed', message, variant: 'error' })
        }
      } finally {
        const elapsed = Date.now() - loadStart
        const minimumLoaderMs = 700
        if (elapsed < minimumLoaderMs) {
          await new Promise((resolve) => {
            window.setTimeout(resolve, minimumLoaderMs - elapsed)
          })
        }

        if (active) {
          setLoading(false)
        }
      }
    }

    loadDashboard()

    return () => {
      active = false
    }
  }, [showToast])

  useEffect(() => {
    return () => {
      if (hotelPhotoPreview) {
        window.URL.revokeObjectURL(hotelPhotoPreview)
      }
    }
  }, [hotelPhotoPreview])

  useEffect(() => {
    if (!editHotelId && hotels.length > 0) {
      setEditHotelId(hotels[0]._id)
    }
  }, [editHotelId, hotels])

  useEffect(() => {
    const selectedHotel = hotels.find((hotel) => hotel._id === editHotelId)
    if (!selectedHotel) {
      return
    }

    setEditForm({
      name: selectedHotel.name || '',
      city: selectedHotel.city || '',
      state: selectedHotel.state || '',
      address: selectedHotel.address || '',
      longitude: selectedHotel.location?.coordinates?.[0] ?? '',
      latitude: selectedHotel.location?.coordinates?.[1] ?? '',
    })
  }, [editHotelId, hotels])

  const handleHotelPhotoChange = (event) => {
    const file = event.target.files?.[0] || null

    if (hotelPhotoPreview) {
      window.URL.revokeObjectURL(hotelPhotoPreview)
    }

    setHotelPhoto(file)
    setHotelPhotoPreview(file ? window.URL.createObjectURL(file) : '')
  }

  const handleHotelSubmit = async (event) => {
    event.preventDefault()

    if (!hotelPhoto) {
      showToast({ title: 'Photo required', message: 'Please choose a hotel photo.', variant: 'error' })
      return
    }
    if (!hotelForm.address.trim() || hotelForm.longitude === '' || hotelForm.latitude === '') {
      showToast({ title: 'Hotel location required', message: 'Provide the exact address and capture or enter its coordinates.', variant: 'error' })
      return
    }

    setAddingHotel(true)

    try {
      const payload = new FormData()
      payload.append('name', hotelForm.name)
      payload.append('city', hotelForm.city)
      payload.append('state', hotelForm.state)
      payload.append('address', hotelForm.address)
      payload.append('longitude', hotelForm.longitude)
      payload.append('latitude', hotelForm.latitude)
      payload.append('photo', hotelPhoto)

      await addHotel(payload)

      showToast({
        title: 'Hotel added',
        message: 'The hotel is now available on the homepage list.',
        variant: 'success',
      })

      setHotelForm({ name: '', city: '', state: '', address: '', longitude: '', latitude: '' })
      setHotelPhoto(null)

      if (hotelPhotoPreview) {
        window.URL.revokeObjectURL(hotelPhotoPreview)
      }
      setHotelPhotoPreview('')

      const refreshedHotels = await getHotels()
      setHotels(refreshedHotels)
    } catch (err) {
      const message = err?.response?.data?.message || 'Unable to add hotel.'
      showToast({ title: 'Add hotel failed', message, variant: 'error' })
    } finally {
      setAddingHotel(false)
    }
  }

  const captureLocation = (target) => {
    if (!navigator.geolocation) {
      showToast({ title: 'Location unavailable', message: 'This browser does not support geolocation.', variant: 'error' })
      return
    }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const values = { longitude: String(coords.longitude), latitude: String(coords.latitude) }
      if (target === 'new') setHotelForm((current) => ({ ...current, ...values }))
      else setEditForm((current) => ({ ...current, ...values }))
    }, () => showToast({ title: 'Location unavailable', message: 'Allow location access or enter the coordinates manually.', variant: 'error' }), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })
  }

  const chartData = useMemo(() => {
    if (!stats?.averageRatings) {
      return []
    }

    return [
      { label: 'Overall', value: stats.averageRatings.overall || 0 },
      { label: 'Food', value: stats.averageRatings.food || 0 },
      { label: 'Service', value: stats.averageRatings.service || 0 },
      { label: 'Ambience', value: stats.averageRatings.ambience || 0 },
    ]
  }, [stats])

  const handleEditSubmit = async (event) => {
    event.preventDefault()

    if (!editHotelId) {
      showToast({ title: 'Select a hotel', message: 'Choose a hotel to edit first.', variant: 'error' })
      return
    }

    setUpdatingHotel(true)

    try {
      await updateHotel(editHotelId, {
        name: editForm.name,
        city: editForm.city,
        state: editForm.state,
        address: editForm.address,
        ...(editForm.longitude !== '' && editForm.latitude !== '' ? { longitude: editForm.longitude, latitude: editForm.latitude } : {}),
      })

      showToast({ title: 'Hotel updated', message: 'Hotel details were updated successfully.', variant: 'success' })

      const refreshedHotels = await getHotels()
      setHotels(refreshedHotels)
    } catch (err) {
      const message = err?.response?.data?.message || 'Unable to update hotel.'
      showToast({ title: 'Update failed', message, variant: 'error' })
    } finally {
      setUpdatingHotel(false)
    }
  }

  const handleViewHotel = async (hotelId) => {
    if (selectedHotelId === hotelId) {
      setSelectedHotelId('')
      setSelectedHotelAnalytics(null)
      return
    }
    setSelectedHotelId(hotelId)
    setSelectedHotelAnalytics(null)
    setReviewsLoading(true)
    try { setSelectedHotelAnalytics(await getHotelAnalytics(hotelId, { page: 1, limit: 5 })) }
    catch (err) { showToast({ title: 'Reviews unavailable', message: err?.response?.data?.message || 'Unable to load hotel reviews.', variant: 'error' }) }
    finally { setReviewsLoading(false) }
  }

  const handleLoadMoreHotelReviews = async () => {
    if (!selectedHotelAnalytics) return
    const nextPage = selectedHotelAnalytics.pagination.currentPage + 1
    setReviewsLoading(true)
    try {
      const next = await getHotelAnalytics(selectedHotelId, { page: nextPage, limit: 5 })
      setSelectedHotelAnalytics((current) => ({ ...next, recentFeedbacks: [...current.recentFeedbacks, ...next.recentFeedbacks] }))
    } catch (err) { showToast({ title: 'Reviews unavailable', message: err?.response?.data?.message || 'Unable to load more reviews.', variant: 'error' }) }
    finally { setReviewsLoading(false) }
  }

  const handleLoadMoreRecentFeedbacks = async () => {
    if (!recentFeedbackPagination || recentFeedbackLoading || recentFeedbackPagination.currentPage >= recentFeedbackPagination.totalPages) return
    const nextPage = recentFeedbackPagination.currentPage + 1
    setRecentFeedbackLoading(true)
    try {
      const result = await getRecentFeedbacks({ page: nextPage, limit: 5 })
      setRecentFeedbacks((current) => [...current, ...(result.feedbacks || [])])
      setRecentFeedbackPagination(result.pagination || null)
    } catch (err) {
      showToast({ title: 'Reviews unavailable', message: err?.response?.data?.message || 'Unable to load more recent feedback.', variant: 'error' })
    } finally {
      setRecentFeedbackLoading(false)
    }
  }

  const handleDeleteHotel = async (hotel) => {
    if (!window.confirm(`Permanently delete ${hotel.name} at ${hotel.address || `${hotel.city}, ${hotel.state}`} and all its reviews and payment records?`)) return
    setHotelDeletingId(hotel._id)
    try {
      await deleteHotel(hotel._id)
      setHotels((current) => current.filter((item) => item._id !== hotel._id))
      setRecentFeedbacks((current) => current.filter((item) => String(item.hotelId?._id || item.hotelId) !== String(hotel._id)))
      setEditHotelId((current) => current === hotel._id ? '' : current)
      if (selectedHotelId === hotel._id) {
        setSelectedHotelId('')
        setSelectedHotelAnalytics(null)
      }
      const freshStats = await getDashboardStats()
      setStats(freshStats)
      showToast({ title: 'Hotel deleted', message: 'The hotel and its associated records were permanently removed.', variant: 'success' })
    } catch (err) { showToast({ title: 'Delete failed', message: err?.response?.data?.message || 'Unable to delete this hotel.', variant: 'error' }) }
    finally { setHotelDeletingId('') }
  }

  const loadMoreAvailable = selectedHotelAnalytics && selectedHotelAnalytics.pagination.currentPage < selectedHotelAnalytics.pagination.totalPages

  return (
    <main className="min-h-[calc(100vh-132px)] bg-primary text-ivory">
      <div className="flex flex-col md:flex-row">
        <Sidebar />
        <Container className="flex-1 py-8">
          <Motion.section {...fadeInUp} className="mb-8 grid gap-6 rounded-[2rem] border border-gold/15 bg-secondary/90 p-6 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="space-y-3">
              <div className="inline-flex rounded-full border border-gold/25 bg-white/5 px-4 py-2 text-xs uppercase tracking-[0.35em] text-goldSoft">
                Add hotel
              </div>
              <h2 className="text-3xl font-semibold text-ivory">Create a hotel with photo upload</h2>
              <p className="max-w-xl text-sm leading-7 text-ivory/70">
                Add a hotel from the admin panel with its name, city, state, and image. The homepage will pick it up from the API.
              </p>
              <div className="grid gap-4 sm:grid-cols-3">
                {hotels.slice(0, 3).map((hotel) => (
                  <Card key={hotel._id} className="overflow-hidden border-white/10 p-3">
                    {hotel.photoUrl ? (
                      <img src={hotel.photoUrl} alt={hotel.name} className="h-28 w-full rounded-2xl object-cover" />
                    ) : (
                      <div className="flex h-28 items-center justify-center rounded-2xl bg-[radial-gradient(circle_at_top,rgba(212,175,55,0.18),transparent_55%)] text-xs uppercase tracking-[0.25em] text-ivory/45">
                        No photo
                      </div>
                    )}
                    <p className="mt-3 text-sm font-semibold text-ivory">{hotel.name}</p>
                    <p className="text-xs text-ivory/55">
                      {hotel.city}, {hotel.state}
                    </p>
                  </Card>
                ))}
              </div>
            </div>

            <form onSubmit={handleHotelSubmit} className="space-y-4 rounded-[1.5rem] border border-white/10 bg-primary/50 p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <InputField
                  label="Hotel name"
                  value={hotelForm.name}
                  onChange={(event) => setHotelForm((current) => ({ ...current, name: event.target.value }))}
                  placeholder="e.g. The Grand Aurelia"
                  required
                />
                <InputField
                  label="City"
                  value={hotelForm.city}
                  onChange={(event) => setHotelForm((current) => ({ ...current, city: event.target.value }))}
                  placeholder="e.g. Jaipur"
                  required
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <InputField
                  label="State"
                  value={hotelForm.state}
                  onChange={(event) => setHotelForm((current) => ({ ...current, state: event.target.value }))}
                  placeholder="e.g. Rajasthan"
                  required
                />
                <InputField label="Exact street address" value={hotelForm.address} onChange={(event) => setHotelForm((current) => ({ ...current, address: event.target.value }))} placeholder="Street, building, locality" required />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <InputField label="Longitude" type="number" step="any" value={hotelForm.longitude} onChange={(event) => setHotelForm((current) => ({ ...current, longitude: event.target.value }))} required />
                <InputField label="Latitude" type="number" step="any" value={hotelForm.latitude} onChange={(event) => setHotelForm((current) => ({ ...current, latitude: event.target.value }))} required />
              </div>
              <LuxuryButton type="button" className="border border-gold/30 bg-transparent text-gold" onClick={() => captureLocation('new')}>Capture current hotel location</LuxuryButton>

              <div className="grid gap-4 sm:grid-cols-[1fr_1.1fr]">
                <label className="block space-y-2">
                  <span className="text-sm font-medium text-ivory/80">Hotel photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleHotelPhotoChange}
                    className="w-full rounded-2xl border border-white/10 bg-secondary px-4 py-3 text-sm text-ivory file:mr-4 file:rounded-full file:border-0 file:bg-gold file:px-4 file:py-2 file:text-sm file:font-semibold file:text-primary"
                    required
                  />
                </label>
              </div>

              {hotelPhotoPreview ? (
                <div className="overflow-hidden rounded-2xl border border-white/10">
                  <img src={hotelPhotoPreview} alt="Hotel preview" className="h-52 w-full object-cover" />
                </div>
              ) : null}

              <div className="flex justify-end">
                <LuxuryButton type="submit" disabled={addingHotel}>
                  {addingHotel ? 'Adding hotel...' : 'Add hotel'}
                </LuxuryButton>
              </div>
            </form>
          </Motion.section>

          <Motion.section {...fadeInUp} className="mb-8 grid gap-6 rounded-[2rem] border border-white/10 bg-secondary/90 p-6 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="space-y-3">
              <div className="inline-flex rounded-full border border-gold/25 bg-white/5 px-4 py-2 text-xs uppercase tracking-[0.35em] text-goldSoft">
                Edit hotel
              </div>
              <h2 className="text-3xl font-semibold text-ivory">Update hotel details or location</h2>
              <p className="max-w-xl text-sm leading-7 text-ivory/70">
                Select a hotel you have added and update its name, city, or state. Leave a field blank to keep it unchanged.
              </p>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4 rounded-[1.5rem] border border-white/10 bg-primary/50 p-5">
              <label className="block space-y-2">
                <span className="text-sm font-medium text-ivory/80">Select hotel</span>
                <select
                  value={editHotelId}
                  onChange={(event) => setEditHotelId(event.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-secondary px-4 py-3 text-sm text-ivory outline-none transition focus:border-gold focus:shadow-[0_0_0_4px_rgba(212,175,55,0.12)]"
                  style={{ colorScheme: 'dark' }}
                >
                  {hotels.map((hotel) => (
                    <option key={hotel._id} value={hotel._id} className="bg-secondary text-ivory" style={{ backgroundColor: '#161616', color: '#F8F6F1' }}>
                      {hotel.name} — {hotel.address || `${hotel.city}, ${hotel.state}`}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <InputField
                  label="Hotel name"
                  value={editForm.name}
                  onChange={(event) => setEditForm((current) => ({ ...current, name: event.target.value }))}
                  placeholder="Updated hotel name"
                />
                <InputField
                  label="City"
                  value={editForm.city}
                  onChange={(event) => setEditForm((current) => ({ ...current, city: event.target.value }))}
                  placeholder="Updated city"
                />
              </div>
              <InputField
                label="State"
                value={editForm.state}
                onChange={(event) => setEditForm((current) => ({ ...current, state: event.target.value }))}
                placeholder="Updated state"
              />
              <InputField label="Exact street address" value={editForm.address} onChange={(event) => setEditForm((current) => ({ ...current, address: event.target.value }))} placeholder="Street, building, locality" />
              <div className="grid gap-4 sm:grid-cols-2"><InputField label="Longitude" type="number" step="any" value={editForm.longitude} onChange={(event) => setEditForm((current) => ({ ...current, longitude: event.target.value }))} /><InputField label="Latitude" type="number" step="any" value={editForm.latitude} onChange={(event) => setEditForm((current) => ({ ...current, latitude: event.target.value }))} /></div>
              <LuxuryButton type="button" className="border border-gold/30 bg-transparent text-gold" onClick={() => captureLocation('edit')}>Capture current hotel location</LuxuryButton>

              <div className="flex justify-end">
                <LuxuryButton type="submit" disabled={updatingHotel}>
                  {updatingHotel ? 'Updating...' : 'Update hotel'}
                </LuxuryButton>
              </div>
            </form>
          </Motion.section>

          <Motion.section {...fadeInUp} className="mb-8 space-y-4 rounded-[2rem] border border-white/10 bg-secondary/90 p-6">
            <div><h2 className="text-2xl font-semibold">Hotel management</h2><p className="mt-1 text-sm text-ivory/60">Open a hotel to review its feedback. Deleting a hotel permanently removes its reviews and payment records.</p></div>
            <div className="space-y-2">{hotels.map((hotel) => <div key={hotel._id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-primary/40 p-3"><button type="button" className="min-w-0 flex-1 text-left" onClick={() => handleViewHotel(hotel._id)}><span className="block font-semibold">{hotel.name}</span><span className="block text-xs text-ivory/55">{hotel.address || `${hotel.city}, ${hotel.state}`} · {hotel.totalReviews || 0} reviews{selectedHotelId === hotel._id ? ' · selected' : ''}</span></button><LuxuryButton type="button" disabled={hotelDeletingId === hotel._id} className="border border-red-300/40 bg-red-950/40 text-red-100" onClick={() => handleDeleteHotel(hotel)}>{hotelDeletingId === hotel._id ? 'Deleting…' : 'Delete hotel'}</LuxuryButton></div>)}</div>
            {selectedHotelId ? <div className="space-y-3 border-t border-white/10 pt-4"><h3 className="text-lg font-semibold">{selectedHotelAnalytics?.hotel?.name || 'Hotel'} reviews</h3>{reviewsLoading && !selectedHotelAnalytics ? <p className="text-sm text-ivory/60">Loading reviews…</p> : null}{selectedHotelAnalytics?.recentFeedbacks?.length ? selectedHotelAnalytics.recentFeedbacks.map((review) => <article key={review._id} className="rounded-xl border border-white/10 bg-primary/50 p-4"><div className="flex flex-wrap justify-between gap-2"><p className="font-medium">{review.userName} · {review.ratings?.overall}/5</p><time className="text-xs text-ivory/45">{new Date(review.createdAt).toLocaleDateString()}</time></div><p className="mt-2 text-sm leading-6 text-ivory/70">{review.suggestion}</p></article>) : selectedHotelAnalytics ? <p className="text-sm text-ivory/55">No reviews for this hotel yet.</p> : null}{loadMoreAvailable ? <LuxuryButton type="button" disabled={reviewsLoading} onClick={handleLoadMoreHotelReviews}>{reviewsLoading ? 'Loading…' : 'Click to see more'}</LuxuryButton> : null}</div> : null}
          </Motion.section>

          <Motion.section {...fadeInUp} className="mb-8 space-y-3">
            <div className="inline-flex rounded-full border border-gold/25 bg-white/5 px-4 py-2 text-xs uppercase tracking-[0.35em] text-goldSoft">
              Admin dashboard
            </div>
            <h1 className="text-4xl font-semibold">Feedback analytics overview</h1>
            <p className="max-w-3xl text-sm leading-7 text-ivory/70">
              Track hotel volume, feedback count, and average category ratings from a refined dashboard interface.
            </p>
          </Motion.section>

          {loading ? (
            <div className="space-y-8" aria-label="Loading dashboard content">
              <section className="grid gap-4 md:grid-cols-3">
                {Array.from({ length: 3 }).map((_, index) => (
                  <Card key={`dash-stat-skeleton-${index}`} className="space-y-3 p-5">
                    <SkeletonBlock className="h-4 w-2/5" />
                    <SkeletonBlock className="h-10 w-1/2" />
                  </Card>
                ))}
              </section>
              <Card className="space-y-4 p-5">
                <SkeletonBlock className="h-6 w-1/3" />
                <SkeletonBlock className="h-64 w-full" />
              </Card>
              <Card className="space-y-4 p-5">
                <SkeletonBlock className="h-6 w-1/3" />
                {Array.from({ length: 3 }).map((_, index) => (
                  <SkeletonBlock key={`recent-skeleton-${index}`} className="h-20 w-full" />
                ))}
              </Card>
            </div>
          ) : error ? (
            <Card className="border-red-400/20 bg-red-500/10 p-4 text-red-100">{error}</Card>
          ) : (
            <div className="space-y-8">
              <section className="grid gap-4 md:grid-cols-3">
                {[
                  { label: 'Total hotels', value: stats?.totalHotels || 0 },
                  { label: 'Total feedbacks', value: stats?.totalFeedbacks || 0 },
                  { label: 'Average overall', value: stats?.averageRatings?.overall || 0 },
                ].map((item) => (
                  <Motion.div key={item.label} {...hoverLift}>
                    <Card className="h-full border-gold/10 p-5">
                      <p className="text-sm text-ivory/60">{item.label}</p>
                      <p className="mt-3 text-3xl font-semibold text-ivory">{item.value}</p>
                    </Card>
                  </Motion.div>
                ))}
              </section>

              <DashboardChart title="Average ratings by category" data={chartData} xKey="label" yKey="value" />

              <section className="space-y-4">
                <div>
                  <h2 className="text-2xl font-semibold text-ivory">Recent feedback</h2>
                  <p className="text-sm text-ivory/60">Latest guest submissions across the system.</p>
                </div>

                <div className="grid gap-4">
                  {recentFeedbacks.length === 0 ? (
                    <Card className="space-y-4 p-6 text-center">
                      <p className="text-xl font-semibold text-ivory">No recent feedback yet.</p>
                      <p className="text-sm leading-7 text-ivory/65">
                        Once guests submit reviews, the latest entries will appear here with category ratings.
                      </p>
                      <div>
                        <Link
                          to="/feedback"
                          className="inline-flex rounded-full border border-gold/40 px-4 py-2 text-sm font-semibold text-gold transition hover:bg-gold hover:text-primary"
                        >
                          Open Feedback Form
                        </Link>
                      </div>
                    </Card>
                  ) : (
                    recentFeedbacks.map((feedback) => (
                      <Card key={feedback._id} className="border-white/10 p-5">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                          <div className="space-y-2">
                            <div>
                              <h3 className="text-lg font-semibold text-ivory">{feedback.userName}</h3>
                              <p className="text-sm text-ivory/60">
                                {feedback.hotelId?.name || 'Hotel'} · {feedback.hotelId?.city || ''} {feedback.hotelId?.state || ''}
                              </p>
                            </div>
                            <p className="max-w-3xl text-sm leading-7 text-ivory/70">{feedback.suggestion}</p>
                          </div>
                          <div className="grid gap-2 text-sm text-ivory/70 sm:text-right">
                            <p>Overall: {feedback.ratings?.overall || 0}</p>
                            <p>Food: {feedback.ratings?.food || 0}</p>
                            <p>Service: {feedback.ratings?.service || 0}</p>
                            <p>Ambience: {feedback.ratings?.ambience || 0}</p>
                          </div>
                        </div>
                      </Card>
                    ))
                  )}
                </div>
                {recentFeedbackPagination && recentFeedbackPagination.currentPage < recentFeedbackPagination.totalPages ? <LuxuryButton type="button" disabled={recentFeedbackLoading} onClick={handleLoadMoreRecentFeedbacks}>{recentFeedbackLoading ? 'Loading reviews...' : 'Click to see more'}</LuxuryButton> : null}
              </section>
            </div>
          )}
        </Container>
      </div>
    </main>
  )
}

export default DashboardPage

