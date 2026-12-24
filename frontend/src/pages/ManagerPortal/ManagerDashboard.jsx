import { useEffect, useState } from 'react'
import { Card, LuxuryButton } from '../../components/ui'
import { useToast } from '../../context/useToast'
import { getManagerDashboard, getManagerTodaySales, logoutManager, setHotelStaffPassword } from '../../services'
import { useAuth } from '../../context/useAuth'

const formatInr = (amount) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
}).format(amount || 0)

function ManagerDashboard({ onEditHotel }) {
  const { managerLogout } = useAuth()
  const { showToast } = useToast()
  const [radiusKm, setRadiusKm] = useState(10)
  const [page, setPage] = useState(1)
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [staffPassword, setStaffPassword] = useState('')
  const [savingStaffPassword, setSavingStaffPassword] = useState(false)
  const [staffPasswordMessage, setStaffPasswordMessage] = useState('')
  const [todaySales, setTodaySales] = useState(null)
  const [todaySalesLoading, setTodaySalesLoading] = useState(false)
  const [todaySalesError, setTodaySalesError] = useState('')

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const result = await getManagerDashboard({ radiusKm, page, limit: 5 })
        if (active) setDashboard((current) => page > 1 && current
          ? { ...result, reviews: [...current.reviews, ...result.reviews] }
          : result)
      } catch (err) {
        if (active) {
          const message = err?.response?.data?.message || 'Unable to load your hotel dashboard.'
          setError(message)
          showToast({ title: 'Dashboard load failed', message, variant: 'error' })
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [page, radiusKm, showToast])

  const handleLogout = async () => {
    try { await logoutManager() } catch { /* Clear local session even if the network is unavailable. */ }
    managerLogout()
  }

  const handleSeeTodaySales = async () => {
    setTodaySalesLoading(true)
    setTodaySalesError('')
    try {
      setTodaySales(await getManagerTodaySales())
    } catch (err) {
      setTodaySalesError(err?.response?.data?.message || "Unable to load today's sales.")
    } finally {
      setTodaySalesLoading(false)
    }
  }

  const handleStaffPassword = async (event) => {
    event.preventDefault()
    setSavingStaffPassword(true)
    setStaffPasswordMessage('')
    try {
      await setHotelStaffPassword(staffPassword)
      setStaffPassword('')
      setStaffPasswordMessage('Shared staff password saved. Give it directly to your staff.')
      setDashboard((current) => ({ ...current, hotel: { ...current.hotel, staffAccessConfigured: true } }))
    } catch (err) {
      setStaffPasswordMessage(err?.response?.data?.message || 'Unable to save the staff password.')
    } finally {
      setSavingStaffPassword(false)
    }
  }

  return (
    <div className="mt-6 space-y-5">
      <div className="flex flex-wrap gap-3">
        <LuxuryButton type="button" disabled={todaySalesLoading} onClick={handleSeeTodaySales}>{todaySalesLoading ? 'Loading today’s sales...' : "See today's sales"}</LuxuryButton>
        <LuxuryButton type="button" className="border border-gold/30 bg-transparent text-gold" onClick={onEditHotel}>Edit hotel details or location</LuxuryButton>
        <LuxuryButton type="button" className="border border-white/15 bg-transparent text-ivory/75" onClick={handleLogout}>Sign out</LuxuryButton>
      </div>
      {todaySalesError ? <Card className="border-red-400/20 bg-red-500/10 p-4 text-sm text-red-100" role="alert">{todaySalesError}</Card> : null}
      {todaySales ? (
        <Card className="border-gold/20 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold">Today's sales</h2>
              <p className="mt-1 text-xs text-ivory/50">India time · {todaySales.dateKey}</p>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase tracking-widest text-ivory/50">Total collection</p>
              <p className="mt-1 text-2xl font-semibold text-goldSoft">{formatInr(todaySales.totalCollectionInr)}</p>
            </div>
          </div>
          <p className="mt-3 text-xs text-ivory/50">Refunded bills remain listed and are excluded from total collection.</p>
          {todaySales.customers?.length ? (
            <div className="mt-4 divide-y divide-white/10 rounded-xl border border-white/10">
              {todaySales.customers.map((customer) => (
                <div key={customer.customerNumber} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <span className="font-medium">#{customer.customerNumber}</span>
                  <span>{formatInr(customer.amountInr)}</span>
                  <span className={customer.status === 'REFUNDED' ? 'text-xs uppercase tracking-wide text-amber-300' : 'text-xs uppercase tracking-wide text-emerald-300'}>
                    {customer.status === 'REFUNDED' ? 'Refunded' : 'Paid'}
                  </span>
                </div>
              ))}
            </div>
          ) : <p className="mt-4 text-sm text-ivory/60">No customers have been assigned a number today.</p>}
        </Card>
      ) : null}
      {error ? <Card className="border-red-400/20 bg-red-500/10 p-4 text-sm text-red-100">{error}</Card> : null}
      {loading && !dashboard ? <p className="text-sm text-ivory/60">Loading hotel analytics…</p> : null}
      {dashboard ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="border-white/10 p-4"><p className="text-xs uppercase tracking-widest text-ivory/50">Hotel</p><p className="mt-2 text-lg font-semibold">{dashboard.hotel.name}</p><p className="text-sm text-ivory/55">{dashboard.hotel.city}, {dashboard.hotel.state}</p></Card>
            <Card className="border-white/10 p-4"><p className="text-xs uppercase tracking-widest text-ivory/50">Overall rating</p><p className="mt-2 text-3xl font-semibold text-goldSoft">{dashboard.hotel.ratingsSummary?.overall || '—'}</p></Card>
            <Card className="border-white/10 p-4"><p className="text-xs uppercase tracking-widest text-ivory/50">Total reviews</p><p className="mt-2 text-3xl font-semibold">{dashboard.hotel.totalReviews}</p></Card>
          </div>

          <Card className="border-gold/15 p-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div><p className="text-xs uppercase tracking-[0.25em] text-goldSoft">Area comparison</p><h2 className="mt-2 text-xl font-semibold">Nearby reviewed hotels</h2></div>
              <label className="space-y-1 text-xs text-ivory/65">Radius (km)<input type="number" min="1" max="1000" value={radiusKm} onChange={(event) => { setPage(1); setRadiusKm(Math.max(1, Math.min(1000, Number(event.target.value) || 1))) }} className="block w-28 rounded-xl border border-white/10 bg-primary px-3 py-2 text-sm text-ivory" /></label>
            </div>
            <p className="mt-4 text-sm text-ivory/70">Your average: <strong className="text-goldSoft">{dashboard.hotel.ratingsSummary?.overall || 0}</strong> · nearby hotel average: <strong>{dashboard.comparison.areaAverageRating}</strong> · {dashboard.comparison.nearbyHotelCount} hotels within {dashboard.comparison.radiusKm} km</p>
            {dashboard.comparison.nearbyHotels.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{dashboard.comparison.nearbyHotels.map((hotel) => <div key={hotel._id} className="rounded-xl border border-white/10 bg-primary/45 p-3"><p className="font-medium">{hotel.name}</p><p className="mt-1 text-xs text-ivory/55">{hotel.city} · {hotel.distanceKm} km</p><p className="mt-2 text-sm text-goldSoft">{hotel.ratingsSummary?.overall || 0} / 5 · {hotel.totalReviews} reviews</p></div>)}</div> : <p className="mt-4 text-sm text-ivory/55">No other reviewed hotels were found within this radius.</p>}
          </Card>

          <Card className="border-white/10 p-5">
            <h2 className="text-xl font-semibold">Staff access</h2>
            <p className="mt-2 text-sm text-ivory/60">{dashboard.hotel.staffAccessConfigured ? 'A shared password is set for this hotel.' : 'Set a shared password so staff can sign in and generate customer feedback QR codes.'}</p>
            <p className="mt-2 text-xs text-ivory/45">Hotel ID for staff: {dashboard.hotel._id}</p>
            <form onSubmit={handleStaffPassword} className="mt-4 flex flex-wrap gap-3">
              <input type="password" value={staffPassword} onChange={(event) => setStaffPassword(event.target.value)} minLength={10} required autoComplete="new-password" placeholder="New shared password (10+ characters)" className="min-w-64 flex-1 rounded-xl border border-white/10 bg-primary px-4 py-3 text-sm text-ivory" />
              <LuxuryButton type="submit" disabled={savingStaffPassword}>{savingStaffPassword ? 'Saving...' : 'Save staff password'}</LuxuryButton>
            </form>
            {staffPasswordMessage ? <p className="mt-3 text-sm text-ivory/70" role="status">{staffPasswordMessage}</p> : null}
          </Card>

          <Card className="border-white/10 p-5">
            <h2 className="text-xl font-semibold">Guest reviews</h2>
            {dashboard.reviews.length ? <div className="mt-4 space-y-3">{dashboard.reviews.map((review) => <article key={review._id} className="rounded-xl border border-white/10 bg-primary/40 p-4"><div className="flex flex-wrap justify-between gap-2"><p className="font-medium">{review.userName} · {review.ratings?.overall}/5 overall</p><time className="text-xs text-ivory/45">{new Date(review.createdAt).toLocaleDateString()}</time></div><p className="mt-2 text-sm leading-6 text-ivory/70">{review.suggestion}</p></article>)}</div> : <p className="mt-3 text-sm text-ivory/55">No guest reviews yet.</p>}
            {dashboard.pagination.currentPage < dashboard.pagination.totalPages ? <LuxuryButton type="button" className="mt-4" disabled={loading} onClick={() => setPage((current) => current + 1)}>{loading ? 'Loading reviews...' : 'Click to see more'}</LuxuryButton> : null}
          </Card>
        </>
      ) : null}
    </div>
  )
}

export default ManagerDashboard
