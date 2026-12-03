/**
 * Hybrid Zero-Lag Persistence Store:
 * 1. On Vercel Serverless (UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN):
 *    - Avoids loading SQLite on cold starts.
 *    - Batches order reads in 1 single Redis MGET roundtrip.
 *    - Tracks monotonic shop_rev / order_rev for <15ms conditional real-time polling.
 *    - Stores upload chunks in Redis so multi-chunk lossless files survive container switches.
 *    - Strict Redis EX TTL auto-expiry for zero long-term data retention.
 * 2. Local / LAN Mode:
 *    - Lazy-loads SQLite (server/db.js) + disk uploads + 0ms Socket.io push.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveRedisConfig() {
  const candidates = [
    ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'],
    ['KV_REST_API_URL', 'KV_REST_API_TOKEN'],
    ['UPSTASH_KV_REST_API_URL', 'UPSTASH_KV_REST_API_TOKEN'],
    ['STORAGE_REST_API_URL', 'STORAGE_REST_API_TOKEN'],
    ['REDIS_REST_URL', 'REDIS_REST_TOKEN']
  ];
  for (const [uKey, tKey] of candidates) {
    if (process.env[uKey] && process.env[tKey]) {
      return { url: process.env[uKey], token: process.env[tKey], source: uKey };
    }
  }
  for (const key of Object.keys(process.env)) {
    if ((key.endsWith('_REST_API_URL') || key.endsWith('_REDIS_REST_URL')) && process.env[key]) {
      const tokenKey = key.replace(/_URL$/, '_TOKEN');
      if (process.env[tokenKey]) {
        return { url: process.env[key], token: process.env[tokenKey], source: key };
      }
    }
  }
  return { url: '', token: '', source: '' };
}

const { url: REDIS_URL, token: REDIS_TOKEN, source: REDIS_SOURCE } = resolveRedisConfig();
export const isRedisEnabled = Boolean(REDIS_URL && REDIS_TOKEN);
export { REDIS_SOURCE };

const DEFAULT_SHOP_ID = 'sms-printing-591315';

const SEED_SHOP = {
  id: DEFAULT_SHOP_ID,
  name: 'SMS Printing Service',
  address: 'Shedbal R S, 591315',
  phone: '+91 98000 59131',
  upi_id: '',
  printer_online: true,
  auto_mode: false,
  auto_delete_after_print: false,
  retention_minutes: 120,
  active_printer_id: 'hp-smart-tank-660',
  pricing: {
    shop_id: DEFAULT_SHOP_ID,
    a4_bw_single: 0,
    a4_bw_double: 0,
    a4_color_single: 0,
    a4_color_double: 0,
    a3_multiplier: 1,
    legal_multiplier: 1,
    id_card_bw: 0,
    id_card_color: 0
  },
  printers: [
    {
      id: 'hp-smart-tank-660',
      shop_id: DEFAULT_SHOP_ID,
      name: 'HP Smart Tank 660-670 series',
      connection_type: 'Wi-Fi',
      status: 'ready',
      supports_duplex: true,
      supports_color: true
    },
    {
      id: 'canon-ir-2625i',
      shop_id: DEFAULT_SHOP_ID,
      name: 'Canon imageRUNNER 2625i (B&W Laser)',
      connection_type: 'Network IPP',
      status: 'ready',
      supports_duplex: true,
      supports_color: false
    },
    {
      id: 'epson-l3250',
      shop_id: DEFAULT_SHOP_ID,
      name: 'Epson EcoTank L3250 Color',
      connection_type: 'USB',
      status: 'ready',
      supports_duplex: false,
      supports_color: true
    }
  ]
};

let dbModPromise = null;
async function getDbMod() {
  if (!dbModPromise) {
    dbModPromise = import('./db.js');
  }
  return dbModPromise;
}

const localShopRevs = new Map();
const localOrderRevs = new Map();
const localChunkBuckets = new Map();

async function redisCmd(...args) {
  const res = await fetch(REDIS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${REDIS_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data.result;
}

export async function getShopRev(shopId = DEFAULT_SHOP_ID) {
  if (isRedisEnabled) {
    const val = await redisCmd('GET', `shop_rev:${shopId}`).catch(() => null);
    return val ? String(val) : '0';
  }
  return String(localShopRevs.get(shopId) || '0');
}

export async function bumpShopRev(shopId = DEFAULT_SHOP_ID) {
  const rev = String(Date.now());
  if (isRedisEnabled) {
    await redisCmd('SET', `shop_rev:${shopId}`, rev).catch(() => {});
  } else {
    localShopRevs.set(shopId, rev);
  }
  return rev;
}

export async function getOrderRev(orderId) {
  if (isRedisEnabled) {
    const val = await redisCmd('GET', `order_rev:${orderId}`).catch(() => null);
    return val ? String(val) : '';
  }
  return String(localOrderRevs.get(orderId) || '');
}

export async function bumpOrderRev(orderId) {
  const rev = String(Date.now());
  if (isRedisEnabled) {
    await redisCmd('SET', `order_rev:${orderId}`, rev, 'EX', '14400').catch(() => {});
  } else {
    localOrderRevs.set(orderId, rev);
  }
  return rev;
}

function hydrateOrderRow(row) {
  if (!row) return null;
  let files = [];
  let editMeta = {};
  try {
    files = JSON.parse(row.files_json || '[]');
  } catch {
    files = [];
  }
  try {
    editMeta = JSON.parse(row.edit_meta_json || '{}');
  } catch {
    editMeta = {};
  }
  return {
    ...row,
    files,
    editMeta
  };
}

export async function saveDataUrlToLocalDisk(dataUrl, prefix = 'asset') {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  if (dataUrl.startsWith('/uploads/') || dataUrl.startsWith('/api/assets/') || dataUrl.startsWith('http')) {
    return dataUrl;
  }
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return '';

  const mime = match[1];
  const base64 = match[2];
  let ext = 'bin';
  if (mime.includes('pdf')) ext = 'pdf';
  else if (mime.includes('png')) ext = 'png';
  else if (mime.includes('jpeg') || mime.includes('jpg')) ext = 'jpg';
  else if (mime.includes('webp')) ext = 'webp';
  else if (mime.includes('svg')) ext = 'svg';

  const { UPLOADS_DIR } = await getDbMod();
  const fileName = `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
  const filePath = path.join(UPLOADS_DIR, fileName);
  fs.writeFileSync(filePath, Buffer.from(base64, 'base64'));
  return `/uploads/${fileName}`;
}

export async function saveAsset(dataUrl, prefix, ttlSeconds = 7200) {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  if (dataUrl.startsWith('/uploads/') || dataUrl.startsWith('/api/assets/') || dataUrl.startsWith('http')) {
    return dataUrl;
  }

  if (isRedisEnabled) {
    const assetId = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    await redisCmd('SET', `asset:${assetId}`, dataUrl, 'EX', String(ttlSeconds));
    return `/api/assets/${assetId}`;
  }

  return saveDataUrlToLocalDisk(dataUrl, prefix);
}

export async function saveUploadChunk(uploadId, index, total, chunk) {
  if (isRedisEnabled) {
    await redisCmd('SET', `chunk:${uploadId}:${index}`, chunk, 'EX', '600');
    return;
  }
  if (!localChunkBuckets.has(uploadId)) {
    localChunkBuckets.set(uploadId, { total, parts: new Array(total), createdAt: Date.now() });
  }
  const bucket = localChunkBuckets.get(uploadId);
  bucket.parts[index] = chunk;
}

export async function completeUploadChunks(uploadId, total, shopId = DEFAULT_SHOP_ID) {
  let fullDataUrl = '';

  if (isRedisEnabled) {
    const count = Number(total) || 0;
    if (count <= 0) return '';
    const keys = Array.from({ length: count }, (_, i) => `chunk:${uploadId}:${i}`);
    const parts = await redisCmd('MGET', ...keys);
    if (!Array.isArray(parts) || parts.some(p => !p)) {
      return '';
    }
    fullDataUrl = parts.join('');
    redisCmd('DEL', ...keys).catch(() => {});
  } else {
    const bucket = localChunkBuckets.get(uploadId);
    if (!bucket || bucket.parts.some(p => !p)) {
      return '';
    }
    fullDataUrl = bucket.parts.join('');
    localChunkBuckets.delete(uploadId);
  }

  const shop = await getShop(shopId);
  const ttlSeconds = ((shop?.retention_minutes || 120) * 60);
  return saveAsset(fullDataUrl, `chunk-${crypto.randomBytes(3).toString('hex')}`, ttlSeconds);
}

export function pruneStaleLocalChunks() {
  const cutoff = Date.now() - 15 * 60 * 1000;
  for (const [k, v] of localChunkBuckets.entries()) {
    if (v.createdAt < cutoff) localChunkBuckets.delete(k);
  }
}

export async function getRedisAsset(assetId) {
  if (!isRedisEnabled) return null;
  return redisCmd('GET', `asset:${assetId}`);
}

export async function deleteAssetUrl(assetUrl) {
  if (!assetUrl) return;
  if (isRedisEnabled && assetUrl.startsWith('/api/assets/')) {
    const assetId = assetUrl.replace('/api/assets/', '');
    await redisCmd('DEL', `asset:${assetId}`).catch(() => {});
    return;
  }
  const { deletePhysicalUpload } = await getDbMod();
  deletePhysicalUpload(assetUrl);
}

export async function getShop(shopId = DEFAULT_SHOP_ID) {
  if (isRedisEnabled) {
    const raw = await redisCmd('GET', `shop:${shopId}`);
    if (raw) return JSON.parse(raw);
    const seed = { ...SEED_SHOP, id: shopId || DEFAULT_SHOP_ID };
    await redisCmd('SET', `shop:${seed.id}`, JSON.stringify(seed));
    return seed;
  }
  const { getShopWithDetails } = await getDbMod();
  return getShopWithDetails(shopId);
}

export async function listShops() {
  if (isRedisEnabled) {
    const s = await getShop(DEFAULT_SHOP_ID);
    return s ? [s] : [];
  }
  const { getAllShops } = await getDbMod();
  return getAllShops();
}

export async function verifyAdminPin(shopId = DEFAULT_SHOP_ID, pin = '') {
  if (process.env.ADMIN_PIN && String(pin).trim() === String(process.env.ADMIN_PIN).trim()) {
    return true;
  }
  if (isRedisEnabled) {
    const pinOverride = await redisCmd('GET', `shop_pin:${shopId}`);
    const expected = pinOverride || '591315';
    return String(pin).trim() === String(expected).trim();
  }
  const { verifyShopAdminPin } = await getDbMod();
  return verifyShopAdminPin(shopId, pin);
}

export async function updateShop(shopId, updates) {
  const existing = await getShop(shopId);
  if (!existing) return null;

  if (isRedisEnabled) {
    const next = {
      ...existing,
      name: updates.name ?? existing.name,
      address: updates.address ?? existing.address,
      phone: updates.phone ?? existing.phone,
      printer_online: updates.printer_online !== undefined ? Boolean(updates.printer_online) : existing.printer_online,
      auto_mode: updates.auto_mode !== undefined ? Boolean(updates.auto_mode) : existing.auto_mode,
      auto_delete_after_print:
        updates.auto_delete_after_print !== undefined
          ? Boolean(updates.auto_delete_after_print)
          : existing.auto_delete_after_print,
      retention_minutes:
        updates.retention_minutes !== undefined
          ? Math.max(15, Math.min(1440, Number(updates.retention_minutes) || 120))
          : existing.retention_minutes,
      active_printer_id: updates.active_printer_id ?? existing.active_printer_id
    };
    await redisCmd('SET', `shop:${shopId}`, JSON.stringify(next));
    if (updates.new_admin_pin && String(updates.new_admin_pin).trim().length >= 4) {
      await redisCmd('SET', `shop_pin:${shopId}`, String(updates.new_admin_pin).trim());
    }
    await bumpShopRev(shopId);
    return next;
  }

  const { db, getShopWithDetails } = await getDbMod();
  db.prepare(`
    UPDATE shops
    SET name = ?, address = ?, phone = ?, printer_online = ?, auto_mode = ?,
        auto_delete_after_print = ?, retention_minutes = ?, active_printer_id = ?
    WHERE id = ?
  `).run(
    updates.name ?? existing.name,
    updates.address ?? existing.address,
    updates.phone ?? existing.phone,
    (updates.printer_online ?? existing.printer_online) ? 1 : 0,
    (updates.auto_mode ?? existing.auto_mode) ? 1 : 0,
    (updates.auto_delete_after_print ?? existing.auto_delete_after_print) ? 1 : 0,
    Math.max(15, Math.min(1440, Number(updates.retention_minutes ?? existing.retention_minutes) || 120)),
    updates.active_printer_id ?? existing.active_printer_id,
    shopId
  );

  if (updates.new_admin_pin && String(updates.new_admin_pin).trim().length >= 4) {
    db.prepare('UPDATE shops SET admin_pin = ? WHERE id = ?').run(
      String(updates.new_admin_pin).trim(),
      shopId
    );
  }

  await bumpShopRev(shopId);
  return getShopWithDetails(shopId);
}

export async function createOrder(shopId, payload) {
  const shop = await getShop(shopId);
  if (!shop) return null;

  const ttlMinutes = Math.max(15, Math.min(1440, Number(shop.retention_minutes) || 120));
  const ttlSeconds = ttlMinutes * 60;
  const orderId = `ORD-${Math.floor(100000 + Math.random() * 900000)}`;
  let token;
  if (isRedisEnabled) {
    token = String(Math.floor(1000 + Math.random() * 9000));
  } else {
    const { generateOrderToken } = await getDbMod();
    token = generateOrderToken(shopId);
  }

  const incomingFiles = Array.isArray(payload.files) ? payload.files : [];
  // Parallel upload saving for instant lossless response
  const savedFiles = await Promise.all(
    incomingFiles.map(async (f, i) => {
      const originalUrl = await saveAsset(f.dataUrl || f.originalUrl || '', `${orderId}-f${i}`, ttlSeconds);
      const previewUrl = f.previewDataUrl
        ? await saveAsset(f.previewDataUrl, `${orderId}-p${i}`, ttlSeconds)
        : (f.isPdf ? '' : originalUrl);
      return {
        id: f.id || `file-${i + 1}`,
        name: f.name || `file-${i + 1}`,
        mime: f.mime || 'application/octet-stream',
        size: Number(f.size || 0),
        isPdf: Boolean(f.isPdf),
        pagesCount: Math.max(1, Number(f.pagesCount || 1)),
        originalUrl,
        previewUrl: previewUrl || originalUrl,
        editedUrl: ''
      };
    })
  );

  const [fallbackPreviewRaw, fallbackPrintRaw] = await Promise.all([
    payload.previewDataUrl
      ? saveAsset(payload.previewDataUrl, `${orderId}-preview`, ttlSeconds)
      : Promise.resolve(''),
    payload.printAssetDataUrl
      ? saveAsset(payload.printAssetDataUrl, `${orderId}-print`, ttlSeconds)
      : Promise.resolve('')
  ]);

  const fallbackPreview = fallbackPreviewRaw || savedFiles[0]?.previewUrl || savedFiles[0]?.originalUrl || '';
  const fallbackPrint = fallbackPrintRaw || savedFiles[0]?.originalUrl || fallbackPreview;

  const totalPages = savedFiles.length > 0
    ? savedFiles.reduce((acc, f) => acc + (f.pagesCount || 1), 0)
    : Math.max(1, Number(payload.pages_count) || 1);

  const initialStatus = shop.auto_mode ? 'printing' : 'waiting_counter';
  const activePrinter = shop.printers.find(p => p.id === shop.active_printer_id)?.name
    || shop.printers[0]?.name
    || 'HP Smart Tank 660-670 series';

  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  const orderObj = {
    id: orderId,
    token,
    shop_id: shopId,
    customer_name: (payload.customer_name || '').trim() || 'Walk-in Customer',
    customer_phone: (payload.customer_phone || '').trim(),
    service_type: payload.service_type || (savedFiles.some(f => !f.isPdf) && savedFiles.length <= 2 ? 'image_or_id' : 'standard_doc'),
    id_doc_label: payload.id_doc_label || (savedFiles.length > 1 ? `${savedFiles.length} Files Shared` : (savedFiles[0]?.name || 'Shared File')),
    paper_size: payload.paper_size || 'A4',
    color_mode: payload.color_mode || 'bw',
    print_sides: payload.print_sides || 'single',
    pages_count: totalPages,
    copies: Math.max(1, Number(payload.copies) || 1),
    price_per_sheet: 0,
    total_amount: 0,
    payment_method: 'none',
    payment_status: 'none',
    status: initialStatus,
    file_name: payload.file_name || savedFiles[0]?.name || 'shared-file',
    preview_url: fallbackPreview,
    print_asset_url: fallbackPrint,
    files_json: JSON.stringify(savedFiles),
    edit_meta_json: JSON.stringify(payload.editMeta || {}),
    printer_name: activePrinter,
    notes: (payload.notes || '').trim(),
    expires_at: expiresIso,
    created_at: nowIso,
    updated_at: nowIso
  };

  if (isRedisEnabled) {
    await Promise.all([
      redisCmd('SET', `order:${orderId}`, JSON.stringify(orderObj), 'EX', String(ttlSeconds)),
      redisCmd('LPUSH', `shop_orders:${shopId}`, orderId)
    ]);
    await Promise.all([
      redisCmd('LTRIM', `shop_orders:${shopId}`, '0', '199'),
      bumpShopRev(shopId),
      bumpOrderRev(orderId)
    ]);
    return hydrateOrderRow(orderObj);
  }

  const { db } = await getDbMod();
  db.prepare(`
    INSERT INTO orders (
      id, token, shop_id, customer_name, customer_phone, service_type, id_doc_label,
      paper_size, color_mode, print_sides, pages_count, copies, price_per_sheet,
      total_amount, payment_method, payment_status, status, file_name,
      preview_url, print_asset_url, files_json, edit_meta_json, printer_name, notes,
      expires_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'none', 'none', ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+' || ? || ' minutes'), datetime('now'), datetime('now'))
  `).run(
    orderObj.id,
    orderObj.token,
    orderObj.shop_id,
    orderObj.customer_name,
    orderObj.customer_phone,
    orderObj.service_type,
    orderObj.id_doc_label,
    orderObj.paper_size,
    orderObj.color_mode,
    orderObj.print_sides,
    orderObj.pages_count,
    orderObj.copies,
    orderObj.status,
    orderObj.file_name,
    orderObj.preview_url,
    orderObj.print_asset_url,
    orderObj.files_json,
    orderObj.edit_meta_json,
    orderObj.printer_name,
    orderObj.notes,
    ttlMinutes
  );

  await Promise.all([bumpShopRev(shopId), bumpOrderRev(orderId)]);
  return hydrateOrderRow(db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId));
}

export async function listShopOrders(shopId) {
  if (isRedisEnabled) {
    const [ids, rev] = await Promise.all([
      redisCmd('LRANGE', `shop_orders:${shopId}`, '0', '199'),
      getShopRev(shopId)
    ]);
    let orders = [];
    if (Array.isArray(ids) && ids.length > 0) {
      // Single MGET batch request (~10ms instead of N roundtrips!)
      const keys = ids.map(id => `order:${id}`);
      const raws = await redisCmd('MGET', ...keys);
      const expiredIds = [];
      (raws || []).forEach((raw, idx) => {
        if (raw) {
          orders.push(hydrateOrderRow(JSON.parse(raw)));
        } else {
          expiredIds.push(ids[idx]);
        }
      });
      if (expiredIds.length > 0) {
        Promise.all(expiredIds.map(eid => redisCmd('LREM', `shop_orders:${shopId}`, '0', eid))).catch(() => {});
      }
    }
    const counts = {
      all: orders.length,
      pending: orders.filter(o => ['order_sent', 'waiting_counter', 'printing'].includes(o.status)).length,
      completed: orders.filter(o => o.status === 'completed').length,
      returned: orders.filter(o => o.status === 'returned').length
    };
    return { orders, counts, rev };
  }

  const { db, purgeExpiredOrders } = await getDbMod();
  purgeExpiredOrders();
  const rows = db.prepare(`
    SELECT * FROM orders WHERE shop_id = ? ORDER BY created_at DESC, rowid DESC
  `).all(shopId);
  const orders = rows.map(hydrateOrderRow);
  const counts = {
    all: orders.length,
    pending: orders.filter(o => ['order_sent', 'waiting_counter', 'printing'].includes(o.status)).length,
    completed: orders.filter(o => o.status === 'completed').length,
    returned: orders.filter(o => o.status === 'returned').length
  };
  const rev = await getShopRev(shopId);
  return { orders, counts, rev };
}

export async function getOrderById(orderId) {
  if (isRedisEnabled) {
    const raw = await redisCmd('GET', `order:${orderId}`);
    return raw ? hydrateOrderRow(JSON.parse(raw)) : null;
  }
  const { db, purgeExpiredOrders } = await getDbMod();
  purgeExpiredOrders();
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  return hydrateOrderRow(row);
}

export async function updateOrder(orderId, fields) {
  const existing = await getOrderById(orderId);
  if (!existing) return null;

  if (isRedisEnabled) {
    const next = {
      ...existing,
      ...fields,
      updated_at: new Date().toISOString()
    };
    delete next.files;
    delete next.editMeta;
    const ttl = Math.max(60, await redisCmd('TTL', `order:${orderId}`).catch(() => 7200));
    await Promise.all([
      redisCmd('SET', `order:${orderId}`, JSON.stringify(next), 'EX', String(ttl)),
      bumpShopRev(existing.shop_id),
      bumpOrderRev(orderId)
    ]);
    return hydrateOrderRow(next);
  }

  const { db } = await getDbMod();
  const sets = [];
  const vals = [];
  for (const [k, v] of Object.entries(fields)) {
    sets.push(`${k} = ?`);
    vals.push(v);
  }
  sets.push("updated_at = datetime('now')");
  vals.push(orderId);
  db.prepare(`UPDATE orders SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
  await Promise.all([bumpShopRev(existing.shop_id), bumpOrderRev(orderId)]);
  return getOrderById(orderId);
}

export async function deleteOrder(orderId) {
  const existing = await getOrderById(orderId);
  if (!existing) return false;

  if (isRedisEnabled) {
    const deletes = [];
    if (existing.preview_url) deletes.push(deleteAssetUrl(existing.preview_url));
    if (existing.print_asset_url) deletes.push(deleteAssetUrl(existing.print_asset_url));
    for (const f of existing.files || []) {
      if (f.originalUrl) deletes.push(deleteAssetUrl(f.originalUrl));
      if (f.previewUrl) deletes.push(deleteAssetUrl(f.previewUrl));
      if (f.editedUrl) deletes.push(deleteAssetUrl(f.editedUrl));
    }
    await Promise.all([
      ...deletes,
      redisCmd('DEL', `order:${orderId}`),
      redisCmd('LREM', `shop_orders:${existing.shop_id}`, '0', orderId),
      bumpShopRev(existing.shop_id),
      bumpOrderRev(orderId)
    ]);
    return true;
  }

  const { db, deleteOrderAssets } = await getDbMod();
  deleteOrderAssets(existing);
  db.prepare('DELETE FROM orders WHERE id = ?').run(orderId);
  await Promise.all([bumpShopRev(existing.shop_id), bumpOrderRev(orderId)]);
  return true;
}

export async function purgeShopOrders(shopId, mode = 'completed') {
  const { orders } = await listShopOrders(shopId);
  const targets = mode === 'all'
    ? orders
    : orders.filter(o => o.status === 'completed' || o.status === 'returned');

  let deleted = 0;
  for (const ord of targets) {
    if (await deleteOrder(ord.id)) deleted++;
  }
  if (deleted > 0) await bumpShopRev(shopId);
  return deleted;
}

export function getLocalUploadsDir() {
  return path.join(__dirname, 'uploads');
}
