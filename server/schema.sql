-- Privacy-First QR Self-Service Print & File Share Schema (SQLite)

CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  upi_id TEXT NOT NULL DEFAULT '',
  admin_pin TEXT NOT NULL DEFAULT '591315',
  printer_online INTEGER NOT NULL DEFAULT 1,
  auto_mode INTEGER NOT NULL DEFAULT 0,
  auto_delete_after_print INTEGER NOT NULL DEFAULT 0,
  retention_minutes INTEGER NOT NULL DEFAULT 120,
  active_printer_id TEXT NOT NULL DEFAULT 'hp-smart-tank-660',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS pricing (
  shop_id TEXT PRIMARY KEY,
  a4_bw_single REAL NOT NULL DEFAULT 0,
  a4_bw_double REAL NOT NULL DEFAULT 0,
  a4_color_single REAL NOT NULL DEFAULT 0,
  a4_color_double REAL NOT NULL DEFAULT 0,
  a3_multiplier REAL NOT NULL DEFAULT 1,
  legal_multiplier REAL NOT NULL DEFAULT 1,
  id_card_bw REAL NOT NULL DEFAULT 0,
  id_card_color REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS printers (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  name TEXT NOT NULL,
  connection_type TEXT NOT NULL DEFAULT 'Wi-Fi',
  status TEXT NOT NULL DEFAULT 'ready',
  supports_duplex INTEGER NOT NULL DEFAULT 1,
  supports_color INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  shop_id TEXT NOT NULL,
  customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
  customer_phone TEXT NOT NULL DEFAULT '',
  service_type TEXT NOT NULL DEFAULT 'standard_doc',
  id_doc_label TEXT NOT NULL DEFAULT 'Document Print',
  paper_size TEXT NOT NULL DEFAULT 'A4',
  color_mode TEXT NOT NULL DEFAULT 'bw',
  print_sides TEXT NOT NULL DEFAULT 'single',
  pages_count INTEGER NOT NULL DEFAULT 1,
  copies INTEGER NOT NULL DEFAULT 1,
  price_per_sheet REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'none',
  payment_status TEXT NOT NULL DEFAULT 'none',
  status TEXT NOT NULL DEFAULT 'waiting_counter',
  file_name TEXT NOT NULL DEFAULT '',
  preview_url TEXT NOT NULL DEFAULT '',
  print_asset_url TEXT NOT NULL DEFAULT '',
  files_json TEXT NOT NULL DEFAULT '[]',
  edit_meta_json TEXT NOT NULL DEFAULT '{}',
  printer_name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL DEFAULT (datetime('now', '+120 minutes')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_orders_shop_status ON orders(shop_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
