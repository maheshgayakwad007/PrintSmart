import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { signAdminToken, requireAdmin, extractBearerToken, verifyAdminToken } from './auth.js';
import {
  isRedisEnabled,
  getRedisAsset,
  saveAsset,
  saveUploadChunk,
  completeUploadChunks,
  pruneStaleLocalChunks,
  getShopRev,
  getOrderRev,
  getShop,
  listShops,
  verifyAdminPin,
  updateShop,
  createOrder,
  listShopOrders,
  getOrderById,
  updateOrder,
  deleteOrder,
  purgeShopOrders,
  getLocalUploadsDir,
  REDIS_SOURCE
} from './store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 4000;
const isVercel = Boolean(process.env.VERCEL);
const UPLOADS_DIR = isVercel
  ? path.join(os.tmpdir(), 'printshop-uploads')
  : getLocalUploadsDir();

export const app = express();
const server = isVercel ? null : http.createServer(app);
const io = isVercel
  ? null
  : new Server(server, {
      cors: {
        origin: '*',
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
      },
      maxHttpBufferSize: 50 * 1024 * 1024
    });

function emitEvent(room, event, data) {
  if (io && room) {
    io.to(room).emit(event, data);
  }
}

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store, no-cache');
  next();
});
if (!isRedisEnabled) {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  app.use('/uploads', express.static(UPLOADS_DIR, {
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'private, no-store');
    }
  }));
}

if (io) {
  io.on('connection', (socket) => {
    socket.on('join:shop', (shopId) => {
      if (shopId) socket.join(`shop:${shopId}`);
    });
    socket.on('join:order', (orderId) => {
      if (orderId) socket.join(`order:${orderId}`);
    });
  });
}

// Health & Runtime Mode Check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mode: isVercel ? (isRedisEnabled ? 'vercel-redis' : 'vercel-tmp') : 'local-sqlite',
    storage: isRedisEnabled ? `redis:${REDIS_SOURCE || 'upstash'}` : (isVercel ? 'ephemeral-tmp' : 'local-sqlite'),
    realtime: isVercel ? 'polling' : 'socket.io',
    timestamp: new Date().toISOString()
  });
});

// Network info so lifetime QR codes resolve LAN IP when accessed on localhost
app.get('/api/network-info', (_req, res) => {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, addrs] of Object.entries(nets)) {
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        candidates.push({ interface: name, address: addr.address });
      }
    }
  }
  const preferred =
    candidates.find(c => /wi-?fi|wlan|ethernet/i.test(c.interface) && c.address.startsWith('192.168.')) ||
    candidates.find(c => c.address.startsWith('192.168.')) ||
    candidates.find(c => c.address.startsWith('10.')) ||
    candidates[0] ||
    null;

  res.json({
    primaryIp: preferred?.address || null,
    addresses: candidates
  });
});

// Serve ephemeral Redis-stored assets
app.get('/api/assets/:assetId', async (req, res) => {
  try {
    const dataUrl = await getRedisAsset(req.params.assetId);
    if (!dataUrl) {
      return res.status(404).json({ error: 'Asset expired or deleted' });
    }
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return res.status(400).send('Invalid asset format');
    }
    const mime = match[1];
    const buf = Buffer.from(match[2], 'base64');
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Single Admin Authentication
app.post('/api/admin/login', async (req, res) => {
  const { shopId = 'sms-printing-591315', pin = '' } = req.body || {};
  const valid = await verifyAdminPin(shopId, pin);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid Admin PIN' });
  }
  const shop = await getShop(shopId);
  const token = signAdminToken(shopId);
  res.json({ token, shop });
});

app.get('/api/admin/me', async (req, res) => {
  const token = extractBearerToken(req);
  const verified = verifyAdminToken(token);
  if (!verified) {
    return res.status(401).json({ authenticated: false });
  }
  const shop = await getShop(verified.shopId);
  res.json({ authenticated: true, shop });
});

// Public shop info (returns sanitized shop profile without admin PIN or customer orders)
app.get('/api/shops', async (_req, res) => {
  const shops = await listShops();
  res.json({ shops });
});

app.get('/api/shops/:shopId', async (req, res) => {
  const shop = await getShop(req.params.shopId);
  if (!shop) {
    return res.status(404).json({ error: 'Shop not found' });
  }
  res.json({ shop });
});

// Admin-only shop settings update
app.patch('/api/shops/:shopId', requireAdmin, async (req, res) => {
  const updated = await updateShop(req.params.shopId, req.body || {});
  if (!updated) {
    return res.status(404).json({ error: 'Shop not found' });
  }
  emitEvent(`shop:${req.params.shopId}`, 'shop:updated', updated);
  res.json({ shop: updated });
});

// Lossless chunked upload support (persists to Redis on Vercel serverless so container switches never fail)
app.post('/api/upload/chunk', async (req, res) => {
  const { uploadId, index, total, chunk } = req.body || {};
  if (!uploadId || typeof index !== 'number' || typeof total !== 'number' || !chunk) {
    return res.status(400).json({ error: 'Invalid chunk payload' });
  }
  try {
    await saveUploadChunk(uploadId, index, total, chunk);
    res.json({ ok: true, received: index + 1, total });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/upload/complete', async (req, res) => {
  const { uploadId, total = 0, shopId = 'sms-printing-591315' } = req.body || {};
  try {
    const savedUrl = await completeUploadChunks(uploadId, total, shopId);
    if (!savedUrl) {
      return res.status(400).json({ error: 'Incomplete upload chunks' });
    }
    res.json({ url: savedUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin-only: list all incoming customer jobs (fast ?sinceRev= conditional skip for <15ms polls)
app.get('/api/shops/:shopId/orders', requireAdmin, async (req, res) => {
  const sinceRev = req.query.sinceRev ? String(req.query.sinceRev) : '';
  const currentRev = await getShopRev(req.params.shopId);
  if (sinceRev && currentRev && sinceRev === String(currentRev)) {
    return res.json({ unchanged: true, rev: currentRev });
  }

  const shop = await getShop(req.params.shopId);
  if (!shop) {
    return res.status(404).json({ error: 'Shop not found' });
  }
  const { orders, counts, rev } = await listShopOrders(req.params.shopId);
  res.json({ orders, counts, rev: rev || currentRev });
});

// Customer tracker: returns status & token only (supports ?sinceRev= fast-path)
app.get('/api/orders/:orderId', async (req, res) => {
  const sinceRev = req.query.sinceRev ? String(req.query.sinceRev) : '';
  const isAdmin = Boolean(verifyAdminToken(extractBearerToken(req)));
  const currentRev = await getOrderRev(req.params.orderId);
  if (!isAdmin && sinceRev && currentRev && sinceRev === String(currentRev)) {
    return res.json({ unchanged: true, rev: currentRev });
  }

  const order = await getOrderById(req.params.orderId);
  if (!order) {
    return res.status(404).json({ error: 'Order expired or deleted' });
  }
  const shop = await getShop(order.shop_id);
  if (isAdmin) {
    return res.json({ order, shop, rev: currentRev });
  }
  res.json({
    order: {
      id: order.id,
      token: order.token,
      shop_id: order.shop_id,
      service_type: order.service_type,
      id_doc_label: order.id_doc_label,
      paper_size: order.paper_size,
      color_mode: order.color_mode,
      print_sides: order.print_sides,
      pages_count: order.pages_count,
      copies: order.copies,
      status: order.status,
      file_name: order.file_name,
      expires_at: order.expires_at,
      created_at: order.created_at
    },
    shop,
    rev: currentRev
  });
});

// Public Customer Upload: share lossless files/images directly to shop queue
app.post('/api/shops/:shopId/orders', async (req, res) => {
  const { shopId } = req.params;
  const created = await createOrder(shopId, req.body || {});
  if (!created) {
    return res.status(404).json({ error: 'Shop not found' });
  }

  emitEvent(`shop:${shopId}`, 'order:created', created);
  if (created.status === 'printing') {
    emitEvent(`shop:${shopId}`, 'order:auto_print', created);
  }
  res.status(201).json({ order: created });
});

// Admin-only: save owner's edited crop / filter / page-space / alignment layout
app.patch('/api/orders/:orderId/edit', requireAdmin, async (req, res) => {
  const existing = await getOrderById(req.params.orderId);
  if (!existing) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const {
    editedDataUrl,
    previewDataUrl,
    paper_size = existing.paper_size,
    color_mode = existing.color_mode,
    copies = existing.copies,
    pages_count = existing.pages_count,
    editMeta = existing.editMeta
  } = req.body || {};

  const shop = await getShop(existing.shop_id);
  const ttlSeconds = (shop?.retention_minutes || 120) * 60;

  const [savedPrintUrl, savedPreviewUrl] = await Promise.all([
    editedDataUrl
      ? saveAsset(editedDataUrl, `${existing.id}-edited`, ttlSeconds)
      : Promise.resolve(existing.print_asset_url),
    previewDataUrl
      ? saveAsset(previewDataUrl, `${existing.id}-edited-prev`, ttlSeconds)
      : Promise.resolve('')
  ]);

  const nextPrintUrl = savedPrintUrl;
  const nextPreviewUrl = savedPreviewUrl
    || (editedDataUrl && !editedDataUrl.startsWith('data:application/pdf') ? nextPrintUrl : existing.preview_url);

  const updated = await updateOrder(existing.id, {
    print_asset_url: nextPrintUrl,
    preview_url: nextPreviewUrl,
    paper_size,
    color_mode,
    pages_count: Math.max(1, Number(pages_count) || 1),
    copies: Math.max(1, Number(copies) || 1),
    edit_meta_json: JSON.stringify(editMeta || {})
  });

  emitEvent(`shop:${updated.shop_id}`, 'order:updated', updated);
  emitEvent(`order:${updated.id}`, 'order:updated', updated);
  res.json({ order: updated });
});

// Admin-only: update print status / printer assignment (supports Auto-Delete After Print)
app.patch('/api/orders/:orderId/status', requireAdmin, async (req, res) => {
  const existing = await getOrderById(req.params.orderId);
  if (!existing) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const {
    status = existing.status,
    printer_name = existing.printer_name
  } = req.body || {};

  const shop = await getShop(existing.shop_id);
  if (status === 'completed' && shop?.auto_delete_after_print) {
    await deleteOrder(existing.id);
    emitEvent(`shop:${existing.shop_id}`, 'order:deleted', { id: existing.id });
    emitEvent(`order:${existing.id}`, 'order:updated', { ...existing, status: 'completed' });
    return res.json({ deleted: true, order: { ...existing, status: 'completed' } });
  }

  const updated = await updateOrder(existing.id, { status, printer_name });
  emitEvent(`shop:${updated.shop_id}`, 'order:updated', updated);
  emitEvent(`order:${updated.id}`, 'order:updated', updated);
  res.json({ order: updated });
});

// Admin-only: permanent privacy delete of single job + uploaded files
app.delete('/api/orders/:orderId', requireAdmin, async (req, res) => {
  const existing = await getOrderById(req.params.orderId);
  if (!existing) {
    return res.status(404).json({ error: 'Order not found' });
  }
  await deleteOrder(existing.id);
  emitEvent(`shop:${existing.shop_id}`, 'order:deleted', { id: existing.id });
  res.json({ deleted: true, id: existing.id });
});

// Admin-only: purge completed or all jobs for privacy
app.delete('/api/shops/:shopId/orders/purge', requireAdmin, async (req, res) => {
  const mode = req.query.mode === 'all' ? 'all' : 'completed';
  const count = await purgeShopOrders(req.params.shopId, mode);
  emitEvent(`shop:${req.params.shopId}`, 'orders:purged', { mode, count });
  res.json({ purged: count, mode });
});

// Admin-only: Print All pending queue orders
app.post('/api/shops/:shopId/print-all', requireAdmin, async (req, res) => {
  const { shopId } = req.params;
  const { printer_name = 'HP Smart Tank 660-670 series' } = req.body || {};
  const { orders } = await listShopOrders(shopId);
  const pending = orders.filter(o => ['order_sent', 'waiting_counter'].includes(o.status));

  const updatedOrders = [];
  for (const ord of pending) {
    const updated = await updateOrder(ord.id, { status: 'printing', printer_name });
    updatedOrders.push(updated);
    emitEvent(`shop:${shopId}`, 'order:updated', updated);
    emitEvent(`order:${ord.id}`, 'order:updated', updated);
  }
  res.json({ count: updatedOrders.length, orders: updatedOrders });
});

// Local Print Bridge API dispatch endpoint
app.post('/api/print-bridge/dispatch', requireAdmin, (req, res) => {
  const { orderId, printerName, copies = 1, paperSize = 'A4', colorMode = 'bw' } = req.body || {};
  res.json({
    dispatched: true,
    spoolJobId: `SPOOL-${Date.now().toString().slice(-6)}`,
    orderId,
    printerName: printerName || 'HP Smart Tank 660-670 series',
    copies,
    paperSize,
    colorMode,
    dispatchedAt: new Date().toISOString()
  });
});

// Serve production frontend if running Express standalone
const DIST_DIR = path.join(__dirname, '..', 'dist');
if (!isVercel && process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

if (!isVercel && server) {
  // Periodically purge expired jobs every 5 minutes for privacy
  setInterval(async () => {
    try {
      if (!isRedisEnabled) {
        const dbMod = await import('./db.js');
        dbMod.purgeExpiredOrders();
      }
      pruneStaleLocalChunks();
    } catch {
      // ignore background purge warnings
    }
  }, 5 * 60 * 1000);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[PrintShop Server] Listening on http://0.0.0.0:${PORT}`);
  });
}

export default app;
