import { useEffect, useMemo, useState } from 'react'
import { motion as Motion } from 'framer-motion'
import { useSearchParams } from 'react-router-dom'
import { useNavigate } from 'react-router-dom'
import { Card, InputField, LuxuryButton, RatingStars, TextareaField } from '../../components/ui'
import Container from '../../components/layout/Container'
import { useToast } from '../../context/useToast'
import { getHotels, submitFeedback } from '../../services'
import { fadeInUp, hoverLift } from '../../utils/motion'

function FeedbackPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const preselectedHotelId = searchParams.get('hotelId') || ''
  const paymentRequestId = searchParams.get('paymentRequestId') || ''
  const customerNumber = searchParams.get('customerNumber') || ''
  const { showToast } = useToast()
  const [hotels, setHotels] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({
    hotelId: '',
    userName: '',
    contact: '',
    suggestion: '',
    ratings: {
      overall: 0,
      food: 0,
      service: 0,
      ambience: 0,
    },
  })

  useEffect(() => {
    let active = true

    const loadHotels = async () => {
      try {
        const result = await getHotels()
        if (active) {
          setHotels(result)
          const hasPreselectedHotel = preselectedHotelId && result.some((hotel) => hotel._id === preselectedHotelId)
          setForm((current) => ({
            ...current,
            hotelId: hasPreselectedHotel ? preselectedHotelId : result?.[0]?._id || '',
          }))
        }
      } catch (err) {
        if (active) {
          const message = err?.response?.data?.message || 'Unable to load hotels for feedback.'
          setError(message)
          showToast({ title: 'Feedback setup failed', message, variant: 'error' })
        }
      }
    }

    loadHotels()

    return () => {
      active = false
    }
  }, [preselectedHotelId, showToast])

  const selectedHotel = useMemo(
    () => hotels.find((hotel) => hotel._id === form.hotelId) || null,
    [form.hotelId, hotels],
  )
  const ratingsComplete = Object.values(form.ratings).every((value) => value >= 1 && value <= 5)
  const canSubmit = Boolean(
    form.hotelId &&
      form.userName.trim() &&
      form.contact.trim() &&
      form.suggestion.trim() &&
      ratingsComplete,
  )

  const updateRating = (field, value) => {
    setForm((current) => ({
      ...current,
      ratings: {
        ...current.ratings,
        [field]: value,
      },
    }))
  }

  const updateField = (field, value) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }))
  }

  const updateRatings = (field, value) => updateRating(field, value)

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (!ratingsComplete) {
      const message = 'Please provide ratings from 1 to 5 for all four categories before submitting.'
      setError(message)
      showToast({ title: 'Validation error', message, variant: 'error' })
      return
    }

    setLoading(true)
    setError('')

    try {
      await submitFeedback({
        hotelId: form.hotelId,
        userName: form.userName,
        contact: form.contact,
        ratings: form.ratings,
        suggestion: form.suggestion,
        ...(paymentRequestId ? { paymentRequestId } : {}),
      })

      showToast({
        title: 'Feedback submitted',
        message: 'Submitted successfully. You can update your latest entry for this hotel for 30 days.',
        variant: 'success',
      })
      if (paymentRequestId) navigate(`/hotels/${form.hotelId}`, { replace: true })
      setForm((current) => ({
        ...current,
        userName: '',
        contact: '',
        suggestion: '',
        ratings: {
          overall: 0,
          food: 0,
          service: 0,
          ambience: 0,
        },
      }))
    } catch (err) {
      const message = err?.response?.data?.message || 'Unable to submit feedback at the moment.'
      setError(message)
      showToast({ title: 'Submission failed', message, variant: 'error' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="bg-primary text-ivory">
      <Container className="py-10 sm:py-14 lg:py-16">
        <Motion.section {...fadeInUp} className="mb-8 space-y-4">
          <div className="inline-flex rounded-full border border-gold/25 bg-white/5 px-4 py-2 text-xs uppercase tracking-[0.35em] text-goldSoft">
            Guest feedback
          </div>
          <h1 className="text-4xl font-semibold sm:text-5xl">Share a refined guest experience review.</h1>
          <p className="max-w-3xl text-base leading-7 text-ivory/70">
            Submit feedback for a selected hotel with four rating categories and a short suggestion note.
          </p>
          {paymentRequestId ? <div className="flex flex-wrap items-center gap-3"><p className="text-goldSoft">Payment confirmed · Customer number {customerNumber}</p><LuxuryButton type="button" className="border border-gold/30 bg-transparent text-gold" onClick={() => navigate(`/hotels/${preselectedHotelId}`)}>Skip feedback</LuxuryButton></div> : <p className="text-sm text-ivory/55">Reviews are always optional and free to submit.</p>}
        </Motion.section>

        <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
          <Motion.aside {...hoverLift} className="space-y-4 rounded-[2rem] border border-white/10 bg-secondary/88 p-6 backdrop-blur-[1px]">
            <h2 className="text-2xl font-semibold text-ivory">Important notes</h2>
            <div className="space-y-3 text-sm leading-6 text-ivory/70">
              <p>Select a hotel before submitting your review.</p>
              <p>
                The same guest can update a recent submission within 30 days. After that, a new feedback entry is created.
              </p>
              <p>All four rating categories are required: overall, food, service, and ambience.</p>
            </div>

            {selectedHotel?.photoUrl ? (
              <Card className="overflow-hidden border border-white/10 bg-primary/40 p-3">
                <img
                  src={selectedHotel.photoUrl}
                  alt={selectedHotel.name}
                  className="h-44 w-full rounded-2xl object-cover"
                />
                <div className="mt-3 text-sm text-ivory/75">
                  <p className="font-semibold text-ivory">{selectedHotel.name}</p>
                  <p className="text-xs text-ivory/60">
                    {selectedHotel.city}, {selectedHotel.state}
                  </p>
                </div>
              </Card>
            ) : null}

            {error ? <Card className="border-red-400/20 bg-red-500/10 p-4 text-sm text-red-100">{error}</Card> : null}
          </Motion.aside>

          <Motion.form
            {...fadeInUp}
            onSubmit={handleSubmit}
            className="space-y-5 rounded-[2rem] border border-gold/15 bg-secondary/90 p-6 shadow-[0_18px_45px_rgba(0,0,0,0.28)] backdrop-blur-[1px]"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <InputField
                label="Name"
                value={form.userName}
                onChange={(event) => updateField('userName', event.target.value)}
                placeholder="Guest name"
                required
              />
              <InputField
                label="Contact"
                value={form.contact}
                onChange={(event) => updateField('contact', event.target.value)}
                placeholder="Phone or email"
                required
              />
            </div>

            <label className="block space-y-2">
              <span className="text-sm font-medium text-ivory/80">Hotel</span>
              <select
                value={form.hotelId}
                onChange={(event) => updateField('hotelId', event.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-secondary px-4 py-3 text-sm text-ivory outline-none transition focus:border-gold focus:shadow-[0_0_0_4px_rgba(212,175,55,0.12)]"
                style={{ colorScheme: 'dark' }}
                required
              >
                <option value="" disabled>
                  Select a hotel
                </option>
                {hotels.map((hotel) => (
                  <option key={hotel._id} value={hotel._id} className="bg-secondary text-ivory" style={{ backgroundColor: '#161616', color: '#F8F6F1' }}>
                    {hotel.name} - {hotel.city}, {hotel.state}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid gap-4 rounded-3xl border border-white/10 bg-white/5 p-4 sm:grid-cols-2">
              {[
                ['overall', 'Overall experience'],
                ['food', 'Food & dining'],
                ['service', 'Service quality'],
                ['ambience', 'Ambience & comfort'],
              ].map(([key, label]) => (
                <div key={key} className="space-y-2">
                  <span className="text-sm font-medium text-ivory/80">{label}</span>
                  <RatingStars value={form.ratings[key]} onChange={(value) => updateRatings(key, value)} />
                </div>
              ))}
            </div>

            <TextareaField
              label="Suggestion"
              value={form.suggestion}
              onChange={(event) => updateField('suggestion', event.target.value)}
              placeholder="Share your suggestion or compliment..."
              maxLength={500}
              required
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-ivory/55">
                {form.suggestion.length}/500 characters {!ratingsComplete ? '· complete all ratings' : ''}
              </p>
              <LuxuryButton type="submit" disabled={loading || !canSubmit}>
                {loading ? 'Submitting...' : 'Submit Feedback'}
              </LuxuryButton>
            </div>
          </Motion.form>
        </div>
      </Container>
    </main>
  )
}

export default FeedbackPage

