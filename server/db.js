import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isServerless = Boolean(process.env.VERCEL);
const DB_PATH = isServerless
  ? path.join(os.tmpdir(), 'printshop.db')
  : path.join(__dirname, 'printshop.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

export const UPLOADS_DIR = isServerless
  ? path.join(os.tmpdir(), 'printshop-uploads')
  : path.join(__dirname, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');
db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));

function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some(c => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

// Safe additive migrations for existing DB files
ensureColumn('shops', 'admin_pin', "TEXT NOT NULL DEFAULT '591315'");
ensureColumn('shops', 'auto_delete_after_print', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('shops', 'retention_minutes', 'INTEGER NOT NULL DEFAULT 120');
ensureColumn('orders', 'files_json', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('orders', 'edit_meta_json', "TEXT NOT NULL DEFAULT '{}'");
ensureColumn('orders', 'expires_at', "TEXT NOT NULL DEFAULT ''");
db.exec('CREATE INDEX IF NOT EXISTS idx_orders_expires ON orders(expires_at);');
db.exec("UPDATE orders SET expires_at = datetime(created_at, '+120 minutes') WHERE expires_at = '' OR expires_at IS NULL");

export function seedDatabaseIfEmpty() {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM shops').get();
  if (countRow.cnt === 0) {
    db.prepare(`
      INSERT INTO shops (id, name, address, phone, upi_id, admin_pin, printer_online, auto_mode, auto_delete_after_print, retention_minutes, active_printer_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'sms-printing-591315',
      'SMS Printing Service',
      'Shedbal R S, 591315',
      '+91 98000 59131',
      '',
      process.env.ADMIN_PIN || '591315',
      1,
      0,
      0,
      120,
      'hp-smart-tank-660'
    );

    db.prepare(`
      INSERT INTO pricing (shop_id, a4_bw_single, a4_bw_double, a4_color_single, a4_color_double, a3_multiplier, legal_multiplier, id_card_bw, id_card_color)
      VALUES (?, 0, 0, 0, 0, 1, 1, 0, 0)
    `).run('sms-printing-591315');

    const insertPrinter = db.prepare(`
      INSERT INTO printers (id, shop_id, name, connection_type, status, supports_duplex, supports_color)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertPrinter.run('hp-smart-tank-660', 'sms-printing-591315', 'HP Smart Tank 660-670 series', 'Wi-Fi', 'ready', 1, 1);
    insertPrinter.run('canon-ir-2625i', 'sms-printing-591315', 'Canon imageRUNNER 2625i (B&W Laser)', 'Network IPP', 'ready', 1, 0);
    insertPrinter.run('epson-l3250', 'sms-printing-591315', 'Epson EcoTank L3250 Color', 'USB', 'ready', 0, 1);
  }
}

export function deletePhysicalUpload(assetUrl) {
  if (!assetUrl || typeof assetUrl !== 'string') return;
  if (!assetUrl.startsWith('/uploads/')) return;
  const rel = assetUrl.replace('/uploads/', '');
  const safeName = path.basename(rel);
  if (!safeName || safeName.startsWith('sample-')) return;
  const fullPath = path.join(UPLOADS_DIR, safeName);
  try {
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  } catch {
    // ignore unlink race
  }
}

export function deleteOrderAssets(order) {
  if (!order) return;
  deletePhysicalUpload(order.preview_url);
  deletePhysicalUpload(order.print_asset_url);
  try {
    const files = JSON.parse(order.files_json || '[]');
    if (Array.isArray(files)) {
      files.forEach((f) => {
        deletePhysicalUpload(f.originalUrl);
        deletePhysicalUpload(f.editedUrl);
        deletePhysicalUpload(f.previewUrl);
      });
    }
  } catch {
    // ignore malformed json
  }
}

export function purgeExpiredOrders() {
  const expired = db.prepare(`
    SELECT * FROM orders
    WHERE expires_at != '' AND datetime(expires_at) <= datetime('now')
  `).all();
  if (expired.length === 0) return 0;

  for (const ord of expired) {
    deleteOrderAssets(ord);
    db.prepare('DELETE FROM orders WHERE id = ?').run(ord.id);
  }
  return expired.length;
}

export function sanitizeShop(shopRow) {
  if (!shopRow) return null;
  const { admin_pin: _pin, ...rest } = shopRow;
  return {
    ...rest,
    printer_online: Boolean(rest.printer_online),
    auto_mode: Boolean(rest.auto_mode),
    auto_delete_after_print: Boolean(rest.auto_delete_after_print),
    retention_minutes: Number(rest.retention_minutes || 120)
  };
}

export function getShopWithDetails(shopId) {
  const shop = db.prepare('SELECT * FROM shops WHERE id = ?').get(shopId);
  if (!shop) return null;
  const pricing = db.prepare('SELECT * FROM pricing WHERE shop_id = ?').get(shopId);
  const printers = db.prepare('SELECT * FROM printers WHERE shop_id = ?').all(shopId);
  return {
    ...sanitizeShop(shop),
    pricing,
    printers: printers.map(p => ({
      ...p,
      supports_duplex: Boolean(p.supports_duplex),
      supports_color: Boolean(p.supports_color)
    }))
  };
}

export function verifyShopAdminPin(shopId, pin) {
  const expectedEnv = process.env.ADMIN_PIN;
  if (expectedEnv && pin === expectedEnv) return true;
  const row = db.prepare('SELECT admin_pin FROM shops WHERE id = ?').get(shopId);
  const expected = row?.admin_pin || '591315';
  return String(pin || '').trim() === String(expected).trim();
}

export function getAllShops() {
  const shops = db.prepare('SELECT * FROM shops ORDER BY created_at ASC').all();
  return shops.map(s => getShopWithDetails(s.id));
}

export function generateOrderToken(shopId) {
  for (let i = 0; i < 20; i++) {
    const token = String(Math.floor(1000 + Math.random() * 9000));
    const existing = db.prepare(`
      SELECT id FROM orders WHERE shop_id = ? AND token = ? AND status != 'completed'
    `).get(shopId, token);
    if (!existing) return token;
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

seedDatabaseIfEmpty();
purgeExpiredOrders();
