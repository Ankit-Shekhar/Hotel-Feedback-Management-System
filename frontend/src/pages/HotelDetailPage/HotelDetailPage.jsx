import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Container from '../../components/layout/Container'
import { Card, LuxuryButton, RatingStars } from '../../components/ui'
import { getFeedbackByHotel, getHotelById } from '../../services'

function HotelDetailPage() {
  const { hotelId } = useParams()
  const [hotel, setHotel] = useState(null)
  const [reviews, setReviews] = useState([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [moreLoading, setMoreLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setPage(1)
    setReviews([])
    setHasMore(false)
    Promise.all([getHotelById(hotelId), getFeedbackByHotel(hotelId, { page: 1, limit: 5 })])
      .then(([hotelData, reviewData]) => {
        if (!active) return
        setHotel(hotelData)
        setReviews(reviewData.feedbacks || [])
        setHasMore((reviewData.pagination?.currentPage || 1) < (reviewData.pagination?.totalPages || 1))
      }).catch((err) => { if (active) setError(err?.response?.data?.message || 'Unable to load hotel details.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [hotelId])

  const loadMore = async () => {
    setMoreLoading(true)
    try {
      const next = page + 1
      const result = await getFeedbackByHotel(hotelId, { page: next, limit: 5 })
      setReviews((current) => [...current, ...(result.feedbacks || [])])
      setPage(next)
      setHasMore(next < (result.pagination?.totalPages || next))
    } catch (err) { setError(err?.response?.data?.message || 'Unable to load more reviews.') }
    finally { setMoreLoading(false) }
  }

  const galleryPhotos = hotel?.photos?.length
    ? hotel.photos
    : hotel?.photoUrl
      ? [{ url: hotel.photoUrl }]
      : []

  return <main className="min-h-[60vh] bg-primary text-ivory"><Container className="space-y-8 py-12">
    {loading ? <Card>Loading hotel details…</Card> : error && !hotel ? <Card role="alert">{error}</Card> : hotel ? <>
      <Card className="space-y-5 border border-gold/20 bg-secondary p-6 sm:p-8">
        {galleryPhotos.length ? <section aria-label={`${hotel.name} photo gallery`} className="space-y-3">
          <img src={galleryPhotos[0].url} alt={`${hotel.name} gallery photo 1`} className="h-64 w-full rounded-2xl object-cover sm:h-96" />
          {galleryPhotos.length > 1 ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{galleryPhotos.slice(1).map((photo, index) => <img key={photo._id || photo.publicId || photo.url || index} src={photo.url} alt={`${hotel.name} gallery photo ${index + 2}`} className="h-32 w-full rounded-xl object-cover sm:h-40" />)}</div> : null}
        </section> : null}
        <h1 className="text-4xl font-semibold">{hotel.name}</h1>
        <p className="text-ivory/65">{hotel.city}, {hotel.state}</p>
        <div className="flex flex-wrap items-center gap-3"><RatingStars value={hotel.ratingsSummary?.overall || 0} /><span>{hotel.ratingsSummary?.overall || 0} average · {hotel.totalReviews || 0} reviews</span></div>
        <LuxuryButton as={Link} to={`/feedback?hotelId=${hotel._id}`}>Write a free review</LuxuryButton>
      </Card>
      <section className="space-y-4"><h2 className="text-2xl font-semibold">Guest reviews</h2>
        {reviews.length ? reviews.map((review) => <Card key={review._id} className="space-y-2 border border-white/10 bg-secondary p-5"><div className="flex flex-wrap justify-between gap-2"><p className="font-semibold">{review.userName}{review.customerNumber ? ` · Customer #${review.customerNumber}` : ''}</p><RatingStars value={review.ratings?.overall || 0} /></div><p className="text-sm leading-6 text-ivory/75">{review.suggestion}</p></Card>) : <Card>No written reviews yet.</Card>}
        {error ? <p role="alert" className="text-red-200">{error}</p> : null}
        {hasMore ? <LuxuryButton type="button" disabled={moreLoading} onClick={loadMore}>{moreLoading ? 'Loading…' : 'Click to see more'}</LuxuryButton> : null}
      </section>
    </> : null}
  </Container></main>
}

export default HotelDetailPage
