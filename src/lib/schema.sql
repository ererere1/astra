PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','operator')),
  display_name TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL UNIQUE,
  tag_id TEXT,
  full_serial_number TEXT,
  email TEXT,
  company_code TEXT,
  business_area TEXT,
  asset_number TEXT,
  sub_number TEXT,
  asset_description TEXT,
  asset_description_group TEXT,
  asset_description_full TEXT,
  serial_number TEXT,
  hostname TEXT,
  inventory_number TEXT,
  cost_center TEXT,
  responsible_cost_center TEXT,
  asset_type TEXT,
  room TEXT,
  warranty_end TEXT,
  raw_data TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_assets_tag ON assets(tag_id);
CREATE INDEX IF NOT EXISTS idx_assets_asset_number ON assets(asset_number);
CREATE INDEX IF NOT EXISTS idx_assets_serial ON assets(serial_number);
CREATE INDEX IF NOT EXISTS idx_assets_full_serial ON assets(full_serial_number);
CREATE INDEX IF NOT EXISTS idx_assets_email ON assets(email);
CREATE INDEX IF NOT EXISTS idx_assets_description ON assets(asset_description);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_number TEXT NOT NULL UNIQUE,
  document_type TEXT NOT NULL,
  requester TEXT,
  document_date TEXT NOT NULL,
  from_code TEXT,
  from_name TEXT,
  to_code TEXT,
  to_name TEXT,
  location TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tickets_date ON tickets(document_date);
CREATE INDEX IF NOT EXISTS idx_tickets_type ON tickets(document_type);
CREATE INDEX IF NOT EXISTS idx_tickets_requester ON tickets(requester);

CREATE TABLE IF NOT EXISTS ticket_assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  asset_id INTEGER REFERENCES assets(id),
  tag_id TEXT,
  category_device TEXT,
  completeness TEXT,
  user_name TEXT,
  additional_data TEXT,
  snapshot TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_ticket_assets_ticket ON ticket_assets(ticket_id);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL,
  pdf_path TEXT,
  html_path TEXT,
  workbook_path TEXT,
  status TEXT NOT NULL DEFAULT 'generated',
  file_size INTEGER,
  generated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_documents_ticket ON documents(ticket_id);

CREATE TABLE IF NOT EXISTS signatures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  signature_role TEXT NOT NULL DEFAULT 'signature',
  source_file TEXT,
  mime_type TEXT,
  width INTEGER,
  height INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS signature_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_key TEXT NOT NULL,
  slot_key TEXT NOT NULL,
  label TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'signature',
  x REAL NOT NULL,
  y REAL NOT NULL,
  w REAL NOT NULL,
  h REAL NOT NULL,
  signature_id INTEGER REFERENCES signatures(id) ON DELETE SET NULL,
  required INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (template_key, slot_key)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  username TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS import_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  total_rows INTEGER NOT NULL DEFAULT 0,
  processed_rows INTEGER NOT NULL DEFAULT 0,
  inserted_rows INTEGER NOT NULL DEFAULT 0,
  updated_rows INTEGER NOT NULL DEFAULT 0,
  skipped_rows INTEGER NOT NULL DEFAULT 0,
  error_rows INTEGER NOT NULL DEFAULT 0,
  message TEXT,
  started_at TEXT,
  finished_at TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS astranet_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  external_message_id TEXT,
  subject TEXT,
  sender TEXT,
  received_at TEXT,
  message_hash TEXT NOT NULL,
  raw_message TEXT NOT NULL,
  extracted_data TEXT,
  detail_data TEXT,
  inbox_meta TEXT,
  request_type TEXT,
  requester TEXT,
  ticket_number TEXT,
  ticket_date TEXT,
  step_status TEXT,
  processing_status TEXT NOT NULL DEFAULT 'new',
  error_message TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_astranet_messages_external
  ON astranet_messages(external_message_id) WHERE external_message_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_astranet_messages_hash ON astranet_messages(message_hash);
CREATE INDEX IF NOT EXISTS idx_astranet_messages_ticket ON astranet_messages(ticket_number);
CREATE INDEX IF NOT EXISTS idx_astranet_messages_status ON astranet_messages(processing_status);
CREATE INDEX IF NOT EXISTS idx_astranet_messages_created ON astranet_messages(created_at);

CREATE TABLE IF NOT EXISTS monitoring_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER REFERENCES astranet_messages(id) ON DELETE SET NULL,
  reference_ticket TEXT NOT NULL,
  problem TEXT,
  device_problem TEXT,
  tag_id TEXT,
  tag_id_normalized TEXT,
  asset_id INTEGER REFERENCES assets(id),
  asset_number TEXT,
  serial_number TEXT,
  asset_description TEXT,
  hostname TEXT,
  email TEXT,
  user_name TEXT,
  fs_update TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  match_status TEXT,
  document_docx_path TEXT,
  document_pdf_path TEXT,
  document_html_path TEXT,
  file_size INTEGER,
  snapshot TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_monitoring_reference ON monitoring_tickets(reference_ticket);
CREATE INDEX IF NOT EXISTS idx_monitoring_tag_norm ON monitoring_tickets(tag_id_normalized);
CREATE INDEX IF NOT EXISTS idx_monitoring_message ON monitoring_tickets(message_id);
CREATE INDEX IF NOT EXISTS idx_monitoring_created ON monitoring_tickets(created_at);

CREATE TABLE IF NOT EXISTS netflow_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  cache_key TEXT NOT NULL,
  query TEXT,
  group_id TEXT,
  group_name TEXT,
  payload TEXT NOT NULL,
  item_count INTEGER NOT NULL DEFAULT 0,
  source_url TEXT,
  fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_netflow_snapshots_kind_key ON netflow_snapshots(kind, cache_key);
CREATE INDEX IF NOT EXISTS idx_netflow_snapshots_fetched ON netflow_snapshots(fetched_at);
