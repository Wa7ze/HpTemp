import axios, { type InternalAxiosRequestConfig } from 'axios'
import { translate, translateDynamic, type TKey } from '../i18n'

// 20 s default; uploads pass their own longer timeout
const api = axios.create({ baseURL: '/api', timeout: 20_000 })
export const UPLOAD_TIMEOUT = 90_000

// Demo mode (login-page preview): every request is answered by in-browser mock data.
// The mock backend is only downloaded when the preview is actually opened.
let demoMode = false
export const setDemoMode = (on: boolean) => { demoMode = on }
export const isDemoMode = () => demoMode

const lazyMockAdapter = async (config: InternalAxiosRequestConfig) => {
  const { mockAdapter } = await import('../demo/mockAdapter')
  return mockAdapter(config)
}

api.interceptors.request.use((config) => {
  if (demoMode) {
    config.adapter = lazyMockAdapter
    return config
  }
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !demoMode && !err.config?.url?.includes('/auth/login')) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

/** Human-readable, translated message for a failed request. Known server
 *  messages are translated; unknown ones are shown as the server sent them. */
export function errorMessage(err: any, fallback: TKey): string {
  if (err?.code === 'ECONNABORTED') return translate('err.timeout')
  if (!err?.response) return translate('err.network')
  const detail = err.response.data?.detail
  if (typeof detail === 'string') return translateDynamic(`srv.${detail}`, detail)
  return translate(fallback)
}

export default api
