import axios from "axios";
import { clearStoredToken, getStoredToken } from "./tokenStorage";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      const requestUrl = error?.config?.url || "";
      const isAuthAttempt =
        requestUrl.includes("/api/auth/login") || requestUrl.includes("/api/auth/register");
      if (!isAuthAttempt) {
        clearStoredToken();
        if (typeof unauthorizedHandler === "function") {
          unauthorizedHandler();
        }
      }
    }
    return Promise.reject(error);
  }
);

export async function fetchHealth() {
  const { data } = await apiClient.get("/api/health");
  return data;
}

export default apiClient;
