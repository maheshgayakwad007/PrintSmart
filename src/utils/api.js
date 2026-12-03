const ADMIN_TOKEN_KEY = 'printview_admin_token';
const SHOP_CACHE_PREFIX = 'printview_shop_cache_';

export const DEFAULT_SHOP_SNAPSHOT = {
  id: 'sms-printing-591315',
  name: 'SMS Printing Service',
  address: 'Shedbal R S, 591315',
  phone: '+91 98000 59131',
  printer_online: true,
  auto_mode: false,
  auto_delete_after_print: false,
  retention_minutes: 120,
  active_printer_id: 'hp-smart-tank-660',
  printers: [
    {
      id: 'hp-smart-tank-660',
      name: 'HP Smart Tank 660-670 series',
      connection_type: 'Wi-Fi',
      status: 'ready'
    }
  ]
};

export function getCachedShop(shopId = 'sms-printing-591315') {
  try {
    const raw = localStorage.getItem(`${SHOP_CACHE_PREFIX}${shopId}`);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore storage errors
  }
  return shopId === 'sms-printing-591315' ? DEFAULT_SHOP_SNAPSHOT : null;
}

export function setCachedShop(shop) {
  if (!shop?.id) return;
  try {
    localStorage.setItem(`${SHOP_CACHE_PREFIX}${shop.id}`, JSON.stringify(shop));
  } catch {
    // ignore storage errors
  }
}

let socketInstance = null;
let realtimeCheckPromise = null;
const NOOP_SOCKET = {
  connected: false,
  emit() {},
  on() {},
  off() {}
};

export function getAdminToken() {
  return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
}

export function setAdminToken(token) {
  if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
  else localStorage.removeItem(ADMIN_TOKEN_KEY);
}

/**
 * Only initialize Socket.io when backend explicitly supports WebSockets (local Node server).
 * On Vercel Serverless, skips failing /socket.io handshakes and relies on 15ms ?sinceRev= polling.
 */
export async function ensureRealtimeSocket() {
  if (socketInstance) return socketInstance;
  if (!realtimeCheckPromise) {
    realtimeCheckPromise = fetch('/api/health', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : {}))
      .catch(() => ({}));
  }
  const health = await realtimeCheckPromise;
  if (health?.realtime !== 'socket.io') {
    return null;
  }
  if (!socketInstance) {
    const { io } = await import('socket.io-client');
    socketInstance = io('/', {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 3,
      timeout: 4000
    });
  }
  return socketInstance;
}

export function getSocket() {
  return socketInstance || NOOP_SOCKET;
}

async function request(url, options = {}, useAuth = false) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (useAuth) {
    const token = getAdminToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * Splits >1.2 MB lossless DataURLs into parallel chunks (stays far under Vercel's 4.5MB function body cap).
 */
export async function uploadLargeDataUrlIfNeeded(dataUrl, shopId = 'sms-printing-591315') {
  if (!dataUrl || dataUrl.length <= 1_200_000) return dataUrl;
  const chunkSize = 1_100_000;
  const total = Math.ceil(dataUrl.length / chunkSize);
  const uploadId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let nextIdx = 0;
  const workerCount = Math.min(3, total);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < total) {
        const i = nextIdx++;
        const chunk = dataUrl.slice(i * chunkSize, (i + 1) * chunkSize);
        await request('/api/upload/chunk', {
          method: 'POST',
          body: JSON.stringify({ uploadId, index: i, total, chunk })
        });
      }
    })
  );

  const { url } = await request('/api/upload/complete', {
    method: 'POST',
    body: JSON.stringify({ uploadId, total, shopId })
  });
  return url;
}

export const api = {
  getHealth: () => request('/api/health'),
  getNetworkInfo: () => request('/api/network-info'),
  getShops: () => request('/api/shops'),
  getShop: async (shopId) => {
    const res = await request(`/api/shops/${shopId}`);
    if (res?.shop) setCachedShop(res.shop);
    return res;
  },

  // Single Admin Authentication
  loginAdmin: async (shopId, pin) => {
    const data = await request('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ shopId, pin })
    });
    if (data.token) setAdminToken(data.token);
    if (data.shop) setCachedShop(data.shop);
    return data;
  },
  checkAdmin: () => request('/api/admin/me', {}, true),
  logoutAdmin: () => setAdminToken(''),

  // Admin Protected Shop & Order Controls
  updateShop: async (shopId, payload) => {
    const res = await request(`/api/shops/${shopId}`, { method: 'PATCH', body: JSON.stringify(payload) }, true);
    if (res?.shop) setCachedShop(res.shop);
    return res;
  },
  getShopOrders: (shopId, sinceRev = '') => {
    const q = sinceRev ? `?sinceRev=${encodeURIComponent(sinceRev)}` : '';
    return request(`/api/shops/${shopId}/orders${q}`, {}, true);
  },
  getOrder: (orderId, sinceRev = '') => {
    const q = sinceRev ? `?sinceRev=${encodeURIComponent(sinceRev)}` : '';
    return request(`/api/orders/${orderId}${q}`, {}, Boolean(getAdminToken()));
  },
  createOrder: (shopId, payload) =>
    request(`/api/shops/${shopId}/orders`, { method: 'POST', body: JSON.stringify(payload) }),
  saveOrderEdit: (orderId, payload) =>
    request(`/api/orders/${orderId}/edit`, { method: 'PATCH', body: JSON.stringify(payload) }, true),
  updateOrderStatus: (orderId, payload) =>
    request(`/api/orders/${orderId}/status`, { method: 'PATCH', body: JSON.stringify(payload) }, true),
  deleteOrder: (orderId) =>
    request(`/api/orders/${orderId}`, { method: 'DELETE' }, true),
  purgeShopOrders: (shopId, mode = 'completed') =>
    request(`/api/shops/${shopId}/orders/purge?mode=${mode}`, { method: 'DELETE' }, true),
  printAllPending: (shopId, printerName) =>
    request(`/api/shops/${shopId}/print-all`, {
      method: 'POST',
      body: JSON.stringify({ printer_name: printerName })
    }, true),
  dispatchPrintBridge: (payload) =>
    request('/api/print-bridge/dispatch', { method: 'POST', body: JSON.stringify(payload) }, true)
};
