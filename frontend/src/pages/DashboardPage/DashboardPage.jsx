import { useEffect, useMemo, useState } from 'react'
import { motion as Motion } from 'framer-motion'
import { Card, LuxuryButton } from '../../components/ui'
import { DashboardChart, SkeletonBlock } from '../../components/common'
import { Sidebar, Container } from '../../components/layout'
import { useToast } from '../../context/useToast'
import { deleteHotel, getDashboardStats, getHotelAnalytics, getHotelById, getHotels, getRecentFeedbacks } from '../../services'
import { fadeInUp, hoverLift } from '../../utils/motion'

function DashboardPage() {
  const { showToast } = useToast()
  const [stats, setStats] = useState(null)
  const [recentFeedbacks, setRecentFeedbacks] = useState([])
  const [hotels, setHotels] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedHotelId, setSelectedHotelId] = useState('')
  const [selectedHotelDetails, setSelectedHotelDetails] = useState(null)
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

  const handleViewHotel = async (hotelId) => {
    if (selectedHotelId === hotelId) {
      setSelectedHotelId('')
      setSelectedHotelAnalytics(null)
      setSelectedHotelDetails(null)
      return
    }
    setSelectedHotelId(hotelId)
    setSelectedHotelAnalytics(null)
    setSelectedHotelDetails(null)
    setReviewsLoading(true)
    try {
      const [analytics, details] = await Promise.all([
        getHotelAnalytics(hotelId, { page: 1, limit: 5 }),
        getHotelById(hotelId)
      ])
      setSelectedHotelAnalytics(analytics)
      setSelectedHotelDetails(details)
    }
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

  const handleDeleteHotel = async (hotel) => {
    if (!window.confirm(`Permanently delete ${hotel.name} at ${hotel.address || `${hotel.city}, ${hotel.state}`} and all its reviews and payment records?`)) return
    setHotelDeletingId(hotel._id)
    try {
      await deleteHotel(hotel._id)
      setHotels((current) => current.filter((item) => item._id !== hotel._id))
      if (selectedHotelId === hotel._id) {
        setSelectedHotelId('')
        setSelectedHotelAnalytics(null)
        setSelectedHotelDetails(null)
      }
      const [freshStats, freshRecent] = await Promise.all([
        getDashboardStats(),
        getRecentFeedbacks({ page: 1, limit: 5 })
      ])
      setStats(freshStats)
      setRecentFeedbacks(freshRecent.feedbacks || [])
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

          <Motion.section {...fadeInUp} className="mb-8 space-y-4 rounded-[2rem] border border-white/10 bg-secondary/90 p-6">
            <div><h2 className="text-2xl font-semibold">Hotel management</h2><p className="mt-1 text-sm text-ivory/60">View hotel details and analytics, or permanently delete a hotel and its associated records.</p></div>
            <div className="space-y-2">{hotels.map((hotel) => <div key={hotel._id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-primary/40 p-3"><button type="button" className="min-w-0 flex-1 text-left" onClick={() => handleViewHotel(hotel._id)}><span className="block font-semibold">{hotel.name}</span><span className="block text-xs text-ivory/55">{hotel.address || `${hotel.city}, ${hotel.state}`} · {hotel.totalReviews || 0} reviews{selectedHotelId === hotel._id ? ' · selected' : ''}</span></button><LuxuryButton type="button" disabled={hotelDeletingId === hotel._id} className="border border-red-300/40 bg-red-950/40 text-red-100" onClick={() => handleDeleteHotel(hotel)}>{hotelDeletingId === hotel._id ? 'Deleting...' : 'Delete hotel'}</LuxuryButton></div>)}</div>
            {selectedHotelId ? <div className="space-y-4 border-t border-white/10 pt-4">
              <section className="space-y-3">
                <h3 className="text-lg font-semibold">Hotel details</h3>
                {selectedHotelDetails ? <>
                  <p className="text-sm text-ivory/70">{selectedHotelDetails.address || 'Address not provided'} · {selectedHotelDetails.city}, {selectedHotelDetails.state}</p>
                  <p className="text-sm text-ivory/70">{selectedHotelDetails.totalReviews || 0} total reviews</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Overall', 'overall'], ['Food', 'food'], ['Service', 'service'], ['Ambience', 'ambience']].map(([label, key]) => <div key={key} className="rounded-lg border border-white/10 bg-primary/45 p-3"><p className="text-xs text-ivory/50">{label}</p><p className="mt-1 font-semibold text-goldSoft">{selectedHotelDetails.ratingsSummary?.[key] || 0}/5</p></div>)}</div>
                  {selectedHotelDetails.location?.coordinates ? <p className="text-xs text-ivory/50">Longitude {selectedHotelDetails.location.coordinates[0]}, latitude {selectedHotelDetails.location.coordinates[1]}</p> : null}
                  {selectedHotelDetails.photos?.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{selectedHotelDetails.photos.map((photo, index) => <img key={photo._id || photo.publicId || index} src={photo.url} alt={`${selectedHotelDetails.name} photo ${index + 1}`} className="h-28 w-full rounded-lg object-cover" />)}</div> : selectedHotelDetails.photoUrl ? <img src={selectedHotelDetails.photoUrl} alt={selectedHotelDetails.name} className="h-36 w-full rounded-lg object-cover sm:w-64" /> : null}
                </> : <p className="text-sm text-ivory/60">{reviewsLoading ? 'Loading hotel details...' : 'Hotel details could not be loaded.'}</p>}
              </section>
              <section className="space-y-3 border-t border-white/10 pt-4">
                <h3 className="text-lg font-semibold">{selectedHotelAnalytics?.hotel?.name || 'Hotel'} reviews</h3>
                {reviewsLoading && !selectedHotelAnalytics ? <p className="text-sm text-ivory/60">Loading reviews...</p> : null}
                {selectedHotelAnalytics?.recentFeedbacks?.length ? selectedHotelAnalytics.recentFeedbacks.map((review) => <article key={review._id} className="rounded-xl border border-white/10 bg-primary/50 p-4"><div className="flex flex-wrap justify-between gap-2"><p className="font-medium">{review.userName} · {review.ratings?.overall}/5</p><time className="text-xs text-ivory/45">{new Date(review.createdAt).toLocaleDateString()}</time></div><p className="mt-2 text-sm leading-6 text-ivory/70">{review.suggestion}</p></article>) : selectedHotelAnalytics ? <p className="text-sm text-ivory/55">No reviews for this hotel yet.</p> : null}
                {loadMoreAvailable ? <LuxuryButton type="button" disabled={reviewsLoading} onClick={handleLoadMoreHotelReviews}>{reviewsLoading ? 'Loading...' : 'Click to see more'}</LuxuryButton> : null}
              </section>
            </div> : null}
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
              <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }).map((_, index) => (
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
              <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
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
                <Motion.div {...hoverLift}>
                  <Card className="h-full border-gold/10 p-5">
                    <p className="text-sm text-ivory/60">Best performing hotel</p>
                    {stats?.bestPerformingHotel ? <><p className="mt-3 text-xl font-semibold text-ivory">{stats.bestPerformingHotel.name}</p><p className="mt-2 text-sm text-goldSoft">{stats.bestPerformingHotel.overallRating}/5 · {stats.bestPerformingHotel.totalReviews} reviews</p><p className="mt-1 text-xs text-ivory/50">{stats.bestPerformingHotel.city}, {stats.bestPerformingHotel.state}</p></> : <p className="mt-3 text-sm text-ivory/60">No reviewed hotels yet.</p>}
                  </Card>
                </Motion.div>
              </section>

              <DashboardChart title="Average ratings by category" data={chartData} xKey="label" yKey="value" />

              <section className="space-y-4">
                <div>
                  <h2 className="text-2xl font-semibold text-ivory">Top 5 recent reviews</h2>
                  <p className="text-sm text-ivory/60">The five latest guest submissions across the system.</p>
                </div>

                <div className="grid gap-4">
                  {recentFeedbacks.length === 0 ? (
                    <Card className="space-y-4 p-6 text-center">
                      <p className="text-xl font-semibold text-ivory">No recent feedback yet.</p>
                      <p className="text-sm leading-7 text-ivory/65">
                        Once guests submit reviews, the latest entries will appear here with category ratings.
                      </p>
                    </Card>
                  ) : (
                    recentFeedbacks.map((feedback) => (
                      <Card key={feedback._id} className="border-white/10 p-5">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                          <div className="space-y-2">
                            <div>
                              <h3 className="text-lg font-semibold text-ivory">{feedback.userName}</h3>
                              <p className="text-sm text-ivory/60">
                                {feedback.hotelId?.name || 'Hotel'} Â· {feedback.hotelId?.city || ''} {feedback.hotelId?.state || ''}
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
              </section>
            </div>
          )}
        </Container>
      </div>
    </main>
  )
}

export default DashboardPage

