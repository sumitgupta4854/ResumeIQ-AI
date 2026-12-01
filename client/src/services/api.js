import axios from 'axios';

// Deployed backend (used for production builds when VITE_API_URL is not provided).
const PROD_API_URL = 'https://resumeiq-server-delta.vercel.app';
const baseURL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? PROD_API_URL : 'http://localhost:5000');

const api = axios.create({ baseURL, timeout: 90000, withCredentials: true });
api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem('resumeiq_token');
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  const gt = localStorage.getItem('resumeiq_guest_token');
  if (gt) cfg.headers['X-Guest-Token'] = gt;
  return cfg;
});
api.interceptors.response.use(
  (r) => {
    const gt = r?.headers?.['x-guest-token'];
    if (gt) localStorage.setItem('resumeiq_guest_token', gt);
    return r;
  },
  (err) => {
    const gt = err?.response?.headers?.['x-guest-token'];
    if (gt) localStorage.setItem('resumeiq_guest_token', gt);
    if (err?.response?.status === 401 && !window.location.pathname.includes('/login')) {
      localStorage.removeItem('resumeiq_token');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);
export default api;
