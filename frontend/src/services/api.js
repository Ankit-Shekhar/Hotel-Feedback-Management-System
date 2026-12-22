import axios from 'axios'
import { ADMIN_TOKEN_KEY, MANAGER_TOKEN_KEY, STAFF_TOKEN_KEY, API_BASE_URL } from '../utils/constants'

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  withCredentials: true,
})

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const isManagerRequest = config.url?.startsWith('/managers/')
    const isStaffRequest = config.url?.startsWith('/staff/') || config.url?.startsWith('/payments/staff/')
    const token = window.localStorage.getItem(isManagerRequest ? MANAGER_TOKEN_KEY : isStaffRequest ? STAFF_TOKEN_KEY : ADMIN_TOKEN_KEY)

    if (token) {
      config.headers = config.headers || {}
      config.headers.Authorization = `Bearer ${token}`
    }
  }

  return config
})

export default api

