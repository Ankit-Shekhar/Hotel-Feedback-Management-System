import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Card, InputField, LuxuryButton } from '../../components/ui'
import Container from '../../components/layout/Container'
import { useAuth } from '../../context/useAuth'
import { createStaffPaymentRequest, getPaymentStatus, getStaffSession, loginStaff, logoutStaff, regenerateStaffPaymentRequest } from '../../services'

function StaffPortal() {
  const { staffToken, isStaffAuthenticated, staffLogin, staffLogout } = useAuth()
  const [form, setForm] = useState({ name: '', hotelId: '', password: '' })
  const [staff, setStaff] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [feedbackUrl, setFeedbackUrl] = useState('')
  const [generating, setGenerating] = useState(false)
  const [amountInr, setAmountInr] = useState('')
  const [payment, setPayment] = useState(null)
  const [paymentStatus, setPaymentStatus] = useState(null)
  const [now, setNow] = useState(Date.now())
  const isLocalFrontend = ['localhost', '127.0.0.1'].includes(window.location.hostname)

  useEffect(() => {
    if (!isStaffAuthenticated) return
    let active = true
    getStaffSession().then((session) => {
      if (active) setStaff(session)
    }).catch((err) => {
      if (active) {
        setError(err?.response?.data?.message || 'Your staff session expired. Please sign in again.')
        staffLogout()
      }
    })
    return () => { active = false }
  }, [isStaffAuthenticated, staffLogout, staffToken])

  useEffect(() => {
    if (!payment?._id) return undefined
    const poll = async () => {
      try { setPaymentStatus(await getPaymentStatus(payment._id)) } catch { /* keep the last known status visible */ }
      setNow(Date.now())
    }
    poll()
    const timer = window.setInterval(poll, 3000)
    return () => window.clearInterval(timer)
  }, [payment?._id])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const result = await loginStaff(form)
      staffLogin(result.token)
      setStaff(result.staff)
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to sign in as staff.')
    } finally {
      setLoading(false)
    }
  }

  const handleLogout = async () => {
    try { await logoutStaff() } catch { /* Clear local session even if the network is unavailable. */ }
    staffLogout()
    setStaff(null)
  }

  const renderPaymentQr = async (result) => {
    const url = `${window.location.origin}/pay/${result.paymentRequest._id}`
    const image = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 2, width: 360 })
    setPayment(result.paymentRequest)
    setPaymentStatus(null)
    setFeedbackUrl(url)
    setQrDataUrl(image)
  }

  const handleGenerateQr = async () => {
    if (!staff?.hotel?._id) return
    if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(amountInr) || Number(amountInr) <= 0) {
      setError('Enter a valid INR amount with no more than two decimal places.')
      return
    }
    setGenerating(true)
    setError('')
    try {
      await renderPaymentQr(await createStaffPaymentRequest(amountInr))
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Unable to create the payment QR. Please try again.')
    } finally {
      setGenerating(false)
    }
  }

  const handleRegenerate = async () => {
    setGenerating(true)
    setError('')
    try { await renderPaymentQr(await regenerateStaffPaymentRequest(payment._id)) }
    catch (err) { setError(err?.response?.data?.message || 'Unable to regenerate the payment QR.') }
    finally { setGenerating(false) }
  }

  const secondsLeft = payment ? Math.max(0, Math.ceil((new Date(payment.expiresAt).getTime() - now) / 1000)) : 0

  return (
    <main className="min-h-[calc(100vh-132px)] bg-primary text-ivory">
      <Container className="py-10 sm:py-14">
        <Card className="mx-auto max-w-xl border border-gold/20 bg-secondary/95 p-6 sm:p-8">
          <p className="text-xs uppercase tracking-[0.3em] text-goldSoft">Hotel staff</p>
          <h1 className="mt-3 text-3xl font-semibold">{staff ? `Welcome, ${staff.name}` : 'Staff sign in'}</h1>
          {staff ? (
            <div className="mt-5 space-y-4">
              <p className="text-sm text-ivory/65">Signed in for {staff.hotel?.name} · {staff.hotel?.city}, {staff.hotel?.state}</p>
              <p className="rounded-xl border border-white/10 bg-primary/45 p-4 text-sm text-ivory/65">Enter the bill in INR. The five-minute QR opens the test checkout page; it is not a UPI account QR.</p>
              <InputField label="Amount (INR)" type="number" min="0.01" step="0.01" value={amountInr} onChange={(event) => setAmountInr(event.target.value)} placeholder="e.g. 850.00" required />
              <LuxuryButton type="button" disabled={generating || Boolean(payment && !['EXPIRED', 'CANCELLED', 'PAID', 'REFUNDED'].includes(paymentStatus?.status))} onClick={handleGenerateQr}>{generating ? 'Generating...' : 'Generate payment page QR'}</LuxuryButton>
              {qrDataUrl ? <div className="space-y-3 rounded-2xl border border-white/10 bg-primary/45 p-4 text-center"><img src={qrDataUrl} alt={`Payment page QR code for ${staff.hotel?.name}`} className="mx-auto w-72 max-w-full rounded-xl bg-white p-2" /><p className="break-all text-xs text-ivory/55">{feedbackUrl}</p><p className="text-sm">₹{(payment.amountPaise / 100).toFixed(2)} · {paymentStatus?.status || payment.status}</p><p className="text-sm">{secondsLeft > 0 ? `QR expires in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}` : 'QR expired'}</p>{paymentStatus?.customerNumber ? <p className="text-lg font-semibold text-goldSoft">Customer number: {paymentStatus.customerNumber}</p> : null}<a href={qrDataUrl} download={`${staff.hotel?.name || 'hotel'}-payment-page-qr.png`} className="inline-flex rounded-full border border-gold/40 px-4 py-2 text-sm font-semibold text-goldSoft">Download QR</a>{secondsLeft === 0 && ['EXPIRED', 'CANCELLED'].includes(paymentStatus?.status) ? <LuxuryButton type="button" disabled={generating} onClick={handleRegenerate}>Payment failed, regenerate QR</LuxuryButton> : null}</div> : null}
              {qrDataUrl ? <div className="space-y-2 rounded-xl border border-gold/20 bg-gold/5 p-3 text-xs leading-5 text-ivory/70"><p>This first QR opens the checkout webpage; scan it with your phone camera, not PhonePe Scan &amp; Pay. {isLocalFrontend ? 'This link uses localhost and can only open on this computer; phone scanning requires a deployed HTTPS frontend.' : ''} Razorpay test mode cannot complete a simulated checkout QR through PhonePe. Use the test UPI IDs shown on the checkout page.</p><a href={feedbackUrl} target="_blank" rel="noreferrer" className="inline-flex rounded-full border border-gold/40 px-4 py-2 font-semibold text-goldSoft">Open payment page</a></div> : null}
              {error ? <p role="alert" className="rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-100">{error}</p> : null}
              <LuxuryButton type="button" onClick={handleLogout}>Sign out</LuxuryButton>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <InputField label="Staff name" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} autoComplete="name" required />
              <InputField label="Hotel ID" value={form.hotelId} onChange={(event) => setForm((current) => ({ ...current, hotelId: event.target.value }))} required />
              <InputField label="Hotel shared staff password" type="password" value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} autoComplete="current-password" required />
              <LuxuryButton type="submit" disabled={loading}>{loading ? 'Signing in...' : 'Sign in'}</LuxuryButton>
            </form>
          )}
          {!staff && error ? <p role="alert" className="mt-4 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-100">{error}</p> : null}
        </Card>
      </Container>
    </main>
  )
}

export default StaffPortal
