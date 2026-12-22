import api from './api'

export const loginStaff = async (credentials) => (await api.post('/staff/login', credentials)).data?.data ?? null
export const getStaffSession = async () => (await api.get('/staff/me')).data?.data?.staff ?? null
export const logoutStaff = () => api.post('/staff/logout')
