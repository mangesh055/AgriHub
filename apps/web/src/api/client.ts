const getBaseUrl = (): string => {
  const envUrl = (import.meta as any).env?.VITE_API_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim()) {
    return envUrl.trim().replace(/\/$/, '');
  }

  // When running on a deployed website (e.g. Vercel HTTPS), use relative API path:
  if (
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return '/api/v1';
  }

  // Local development fallback
  return 'http://localhost:4000/api/v1';
};

export const API_BASE_URL = getBaseUrl();

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = localStorage.getItem('agrihub_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {})
  };

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.error || `HTTP ${response.status}: ${response.statusText}`);
  }

  return response.json();
}

export const api = {
  // Auth & Farmer
  getMe: () => apiRequest<any>('/auth/me'),
  getProfile: () => apiRequest<any>('/auth/profile'),
  updateProfile: (data: any) =>
    apiRequest<any>('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  login: (credentials: any) =>
    apiRequest<any>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials)
    }),
  register: (data: any) =>
    apiRequest<any>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // Farms
  getFarms: () => apiRequest<any[]>('/farms'),
  getFarm: (id: string) => apiRequest<any>(`/farms/${id}`),
  createFarm: (farm: any) =>
    apiRequest<any>('/farms', {
      method: 'POST',
      body: JSON.stringify(farm)
    }),
  updateFarm: (id: string, updates: any) =>
    apiRequest<any>(`/farms/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates)
    }),
  deleteFarm: (id: string) =>
    apiRequest<{ success: boolean; message: string }>(`/farms/${id}`, {
      method: 'DELETE'
    }),
  reverseGeocode: (lat: number, lng: number) =>
    apiRequest<{ success: boolean; village: string; taluka: string; district: string; state: string; displayName?: string }>(
      `/farms/reverse-geocode?lat=${lat}&lng=${lng}`
    ),

  // Soil & Crops
  getSoilRecords: (farmId: string) => apiRequest<any[]>(`/farms/${farmId}/soil-records`),
  extractSoilReport: (payload: { fileName?: string; fileContent?: string; rawText?: string }) =>
    apiRequest<any>('/farms/extract-soil-report', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getCropCycles: (farmId: string) => apiRequest<any[]>(`/farms/${farmId}/crop-cycles`),
  createCropCycle: (farmId: string, payload: any) =>
    apiRequest<any>(`/farms/${farmId}/crop-cycles`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getCropRecommendations: (farmId: string, season: string = 'KHARIF') =>
    apiRequest<any>('/crops/recommendations', {
      method: 'POST',
      body: JSON.stringify({ farmId, season })
    }),

  // Weather & Risk
  getCurrentWeather: (farmId?: string) =>
    apiRequest<any>(`/weather/current${farmId ? `?farmId=${farmId}` : ''}`),
  getWeatherForecast: (farmId?: string) =>
    apiRequest<any>(`/weather/forecast${farmId ? `?farmId=${farmId}` : ''}`),
  getWeatherAlerts: (farmId?: string) =>
    apiRequest<any>(`/weather/alerts${farmId ? `?farmId=${farmId}` : ''}`),
  getComprehensiveWeather: (params?: string | { farmId?: string; lat?: number; lng?: number; village?: string }) => {
    if (typeof params === 'string') {
      return apiRequest<any>(`/weather/comprehensive${params ? `?farmId=${params}` : ''}`);
    }
    if (params && typeof params === 'object') {
      const q = new URLSearchParams();
      if (params.farmId) q.set('farmId', params.farmId);
      if (params.lat !== undefined) q.set('lat', String(params.lat));
      if (params.lng !== undefined) q.set('lng', String(params.lng));
      if (params.village) q.set('village', params.village);
      const qs = q.toString();
      return apiRequest<any>(`/weather/comprehensive${qs ? `?${qs}` : ''}`);
    }
    return apiRequest<any>('/weather/comprehensive');
  },
  getAgronomicInputs: (farmId?: string) =>
    apiRequest<any[]>(`/weather/agronomic-inputs${farmId ? `?farmId=${farmId}` : ''}`),

  // IoT & Irrigation
  getLatestTelemetry: (farmId?: string) =>
    apiRequest<any>(`/iot/latest${farmId ? `?farmId=${farmId}` : ''}`),
  getTelemetryHistory: (farmId?: string) =>
    apiRequest<any>(`/iot/history${farmId ? `?farmId=${farmId}` : ''}`),
  simulateTelemetry: (payload: any) =>
    apiRequest<any>('/iot/simulate', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getIrrigationRecommendation: (farmId?: string) =>
    apiRequest<any>(`/iot/irrigation-recommendation${farmId ? `?farmId=${farmId}` : ''}`),

  // Crop Disease Detection
  diagnoseDisease: (cropCycleId: string, payload: any) =>
    apiRequest<any>(`/crops/${cropCycleId}/diagnose`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getDiagnoses: (cropCycleId: string) =>
    apiRequest<any[]>(`/crops/${cropCycleId}/diagnoses`),

  // Market & Mandis
  getMarketCrops: () => apiRequest<string[]>('/market/crops'),
  getMandiPrices: (crop: string = 'Soybean') =>
    apiRequest<any[]>(`/market/prices?crop=${encodeURIComponent(crop)}`),
  getMandiComparison: (crop: string = 'Soybean', quantity: number = 45) =>
    apiRequest<any[]>(`/market/comparison?crop=${encodeURIComponent(crop)}&quantity=${quantity}`),
  getMarketDecision: (crop: string = 'Soybean', lat?: number, lng?: number) => {
    const params = new URLSearchParams({ crop });
    if (lat !== undefined && lng !== undefined) {
      params.set('lat', String(lat));
      params.set('lng', String(lng));
    }
    return apiRequest<any>(`/market/decision-support?${params.toString()}`);
  },

  // Expenses & Profit
  getExpenses: (farmId: string) => apiRequest<any[]>(`/farms/${farmId}/expenses`),
  addExpense: (farmId: string, expense: any) =>
    apiRequest<any>(`/farms/${farmId}/expenses`, {
      method: 'POST',
      body: JSON.stringify(expense)
    }),
  getProfitSummary: (farmId: string) =>
    apiRequest<any>(`/farms/${farmId}/profit-summary`),

  // Knowledge: Schemes & Seeds
  getSchemes: () => apiRequest<any[]>('/knowledge/schemes'),
  getSeeds: (crop?: string) =>
    apiRequest<any[]>(`/knowledge/seeds${crop ? `?crop=${crop}` : ''}`),

  // AI Assistant Chat
  askAssistant: (farmId: string, message: string) =>
    apiRequest<{ reply: string; timestamp: string }>('/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ farmId, message })
    }),

  // Unified Decision Engine Master Directive
  getUnifiedAction: (farmId?: string) =>
    apiRequest<any>(`/unified/action${farmId ? `?farmId=${farmId}` : ''}`)
};
