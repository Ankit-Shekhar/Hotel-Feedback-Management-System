import api from './api'

export const getHotels = async (params = {}) => {
  const { data } = await api.get('/hotels', { params })
  return data?.data ?? []
}

export const getNearbyHotels = async ({ longitude, latitude, radiusKm }) => {
  const { data } = await api.get('/hotels/nearby', { params: { longitude, latitude, radiusKm } })
  return data?.data ?? []
}

export const getHotelById = async (hotelId) => {
  const { data } = await api.get(`/hotels/${hotelId}`)
  return data?.data ?? null
}

export const getAllHotels = getHotels


