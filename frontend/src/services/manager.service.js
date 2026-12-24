import api from './api'

export const registerManager = async (credentials) => (await api.post('/managers/register', credentials)).data?.data ?? null
export const loginManager = async (credentials) => (await api.post('/managers/login', credentials)).data?.data ?? null
export const getManagerSession = async () => (await api.get('/managers/me')).data?.data?.manager ?? null
export const getManagerHotel = async () => (await api.get('/managers/hotel')).data?.data ?? null
export const registerManagerHotel = async (payload) => (await api.post('/managers/hotel', payload)).data?.data ?? null
export const addManagerHotelPhotos = async (payload) => (await api.post('/managers/hotel/photos', payload)).data?.data ?? null
export const replaceManagerHotelPhoto = async (photoId, payload) => (await api.put(`/managers/hotel/photos/${photoId}`, payload)).data?.data ?? null
export const deleteManagerHotelPhoto = async (photoId) => (await api.delete(`/managers/hotel/photos/${photoId}`)).data?.data ?? null
export const reorderManagerHotelPhotos = async (photoIds) => (await api.patch('/managers/hotel/photos/order', { photoIds })).data?.data ?? null
export const updateManagerHotel = async (payload) => (await api.patch('/managers/hotel', payload)).data?.data ?? null
export const getManagerDashboard = async (params) => (await api.get('/managers/dashboard', { params })).data?.data ?? null
export const getManagerTodaySales = async () => (await api.get('/managers/sales/today')).data?.data ?? null
export const setHotelStaffPassword = async (password) => (await api.put('/managers/staff-password', { password })).data?.data ?? null
export const logoutManager = () => api.post('/managers/logout')
