import api from './api'

export const createStaffPaymentRequest = async (amountInr) => {
  const { data } = await api.post('/payments/staff/requests', { amountInr }, {
    headers: { 'Idempotency-Key': crypto.randomUUID() },
  })
  return data?.data
}

export const regenerateStaffPaymentRequest = async (requestId) => {
  const { data } = await api.post(`/payments/staff/requests/${requestId}/regenerate`)
  return data?.data
}

export const getPaymentRequest = async (requestId) => {
  const { data } = await api.get(`/payments/requests/${requestId}`)
  return data?.data
}

export const getPaymentStatus = async (requestId) => {
  const { data } = await api.get(`/payments/requests/${requestId}/status`)
  return data?.data
}

export const verifyPayment = async (requestId, payload) => {
  const { data } = await api.post(`/payments/requests/${requestId}/verify`, payload)
  return data?.data
}
