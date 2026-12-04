import axios from 'axios';
import { beginRequest, endRequest } from './requestActivity';
import { installDataCache, registerDataCache } from './dataCache';
import { clearStoredSession } from './utils/authSession';

const api = axios.create({
  baseURL: '/api',
});

registerDataCache(installDataCache(api, () => JSON.stringify([
  localStorage.getItem('access') || 'anonymous',
  localStorage.getItem('role'), localStorage.getItem('selected_barangay_id'),
])));

const isAuthEndpoint = (url = '') => (
  url.includes('/token/') ||
  url.includes('/token/refresh/') ||
  url.includes('/register/')
);

let renewal = null;
const renewSession = (refresh) => {
  if (renewal?.token === refresh) return renewal.promise;
  const activity = beginRequest();
  const promise = axios.post('/api/token/refresh/', { refresh }).then((response) => {
    if (localStorage.getItem('refresh') !== refresh) throw new Error('The signed-in account changed during session renewal.');
    localStorage.setItem('access', response.data.access);
    return response;
  }).finally(() => {
    endRequest(activity);
    if (renewal?.promise === promise) renewal = null;
  });
  renewal = { token: refresh, promise };
  return promise;
};

// Request interceptor to add token to headers
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('access');
    if (token && !isAuthEndpoint(config.url)) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor to handle token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (!originalRequest) {
      return Promise.reject(error);
    }

    // If error is 401 and we haven't already retried
    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !isAuthEndpoint(originalRequest.url)
    ) {
      originalRequest._retry = true;

      let attemptedRefresh;
      try {
        const refresh = localStorage.getItem('refresh');
        attemptedRefresh = refresh;
        if (!refresh) {
          if (localStorage.getItem('access')) {
            clearStoredSession({ notify: true });
            window.location.href = '/login';
          }
          return Promise.reject(error);
        }
        const response = await renewSession(refresh);

        // Retry original request with new token
        originalRequest.headers.Authorization = `Bearer ${response.data.access}`;
        return api(originalRequest);
      } catch (refreshError) {
        // Refresh failed, clear tokens and redirect to login
        if (localStorage.getItem('refresh') === attemptedRefresh) {
          clearStoredSession({ notify: true });
          window.location.href = '/login';
        }
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default api;
