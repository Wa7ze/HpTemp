import axios from 'axios'
import { mockAdapter } from '../demo/mockAdapter'

const api = axios.create({ baseURL: '/api' })

// Demo mode (login-page preview): every request is answered by in-browser mock data
let demoMode = false
export const setDemoMode = (on: boolean) => { demoMode = on }

api.interceptors.request.use((config) => {
  if (demoMode) {
    config.adapter = mockAdapter
    return config
  }
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !demoMode) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

export default api
