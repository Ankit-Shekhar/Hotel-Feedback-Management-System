import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Container from '../../components/layout/Container'
import { Card, LuxuryButton } from '../../components/ui'
import { getPaymentRequest, getPaymentStatus, verifyPayment } from '../../services'

const loadCheckout = () => new Promise((resolve, reject) => {
  if (window.Razorpay) return resolve()
  const existing = document.querySelector('script[data-razorpay-checkout]')
  if (existing) {
    existing.addEventListener('load', resolve, { once: true })
    existing.addEventListener('error', reject, { once: true })
    return
  }
  const script = document.createElement('script')
  script.src = 'https://checkout.razorpay.com/v1/checkout.js'
  script.async = true
  script.dataset.razorpayCheckout = 'true'
  script.onload = resolve
  script.onerror = reject
  document.body.appendChild(script)
})

function PaymentPage() {
  const { requestId } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      const result = await getPaymentStatus(requestId)
      setStatus(result)
      if (result.status === 'PAID' && result.customerNumber) {
        navigate(`/feedback?hotelId=${result.hotel?._id || data?.paymentRequest?.hotel?._id || ''}&paymentRequestId=${requestId}&customerNumber=${result.customerNumber}`, { replace: true })
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to check payment status.')
    }
  }, [data?.paymentRequest?.hotel?._id, navigate, requestId])

  useEffect(() => {
    let active = true
    getPaymentRequest(requestId).then((value) => { if (active) setData(value) }).catch((err) => {
      if (active) setError(err?.response?.data?.message || 'This payment request could not be found.')
    })
    return () => { active = false }
  }, [requestId])

  useEffect(() => {
    if (!data) return undefined
    const timer = window.setInterval(refresh, 3000)
    refresh()
    return () => window.clearInterval(timer)
  }, [data, refresh])

  const startPayment = async () => {
    if (!data?.canStartAttempt) return
    setBusy(true)
    setError('')
    try {
      await loadCheckout()
      const checkout = new window.Razorpay({
        key: data.keyId,
        amount: data.paymentRequest.amountPaise,
        currency: 'INR',
        name: data.paymentRequest.hotel?.name || 'Hotel',
        description: 'Hotel food payment',
        order_id: data.orderId,
        handler: async (response) => {
          try {
            await verifyPayment(requestId, response)
            await refresh()
          } catch (err) {
            setError(err?.response?.data?.message || 'Payment was submitted, but confirmation is still pending. Keep this page open.')
          } finally { setBusy(false) }
        },
        modal: { ondismiss: () => setBusy(false) },
        theme: { color: '#d4af37' },
      })
      checkout.on('payment.failed', () => {
        setBusy(false)
        refresh()
      })
      checkout.open()
    } catch {
      setError('Razorpay Checkout could not be opened. Please try again while the QR is valid.')
      setBusy(false)
    }
  }

  const amount = data?.paymentRequest?.amountPaise ? (data.paymentRequest.amountPaise / 100).toFixed(2) : ''
  return <main className="min-h-[60vh] bg-primary text-ivory"><Container className="py-12"><Card className="mx-auto max-w-xl space-y-5 border border-gold/20 bg-secondary p-7">
    <p className="text-xs uppercase tracking-[0.3em] text-goldSoft">Secure test payment</p>
    <h1 className="text-3xl font-semibold">{data?.paymentRequest?.hotel?.name || 'Hotel payment'}</h1>
    <p className="text-sm leading-6 text-ivory/65">This test checkout simulates payment and does not charge real money. A QR shown inside Razorpay Checkout is also simulated; PhonePe cannot complete it as a real UPI payment in test mode.</p>
    {data ? <p className="text-2xl">₹{amount}</p> : <p>Loading payment request…</p>}
    {status?.status === 'PAYMENT_PENDING' ? <p className="text-ivory/70">Payment is being confirmed. Keep this page open.</p> : null}
    {status?.status === 'PAID' ? <p>Payment confirmed. Your customer number is {status.customerNumber}.</p> : null}
    {status?.status === 'EXPIRED' || (data && !data.canStartAttempt && status?.status !== 'PAYMENT_PENDING' && status?.status !== 'PAID') ? <p>This QR has expired. Ask hotel staff for a new QR.</p> : null}
    {error ? <p role="alert" className="text-red-200">{error}</p> : null}
    <LuxuryButton type="button" disabled={!data?.canStartAttempt || busy} onClick={startPayment}>{busy ? 'Opening Razorpay…' : 'Pay with Razorpay'}</LuxuryButton>
    {data?.canStartAttempt ? <p className="text-xs leading-5 text-ivory/55">For a simulated UPI result in Checkout, use Razorpay’s test UPI IDs: success@razorpay or failure@razorpay.</p> : null}
  </Card></Container></main>
}

export default PaymentPage
