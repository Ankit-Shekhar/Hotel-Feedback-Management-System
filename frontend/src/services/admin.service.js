import api from './api'

export const loginAdmin = async (credentials) => {
  const { data } = await api.post('/admin/login', credentials)
  return data?.data ?? null
}

export const getDashboardStats = async () => {
  const { data } = await api.get('/admin/dashboard')
  return data?.data ?? { totalHotels: 0, totalFeedbacks: 0, averageRatings: {} }
}

export const getDashboardSummary = getDashboardStats

export const getHotelAnalytics = async (hotelId, params = {}) => {
  const { data } = await api.get(`/admin/analytics/${hotelId}`, { params })
  return data?.data ?? null
}

export const deleteHotel = async (hotelId) => {
  const { data } = await api.delete(`/admin/hotels/${hotelId}`)
  return data?.data ?? null
}


