-- One row per customer: what the chat list in the inbox shows.
CREATE TABLE customers (
  id TEXT PRIMARY KEY,                     -- WhatsApp number, "fb…", "ig…" or "web…"
  name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'bot',      -- need | bot | order | done
  reason TEXT NOT NULL DEFAULT '',         -- why the chat needs a person
  unread INTEGER NOT NULL DEFAULT 0,
  first_at INTEGER NOT NULL,
  last_at INTEGER NOT NULL,
  last_author TEXT NOT NULL DEFAULT '',
  last_text TEXT NOT NULL DEFAULT '',
  last_customer_at INTEGER NOT NULL DEFAULT 0,
  orders TEXT NOT NULL DEFAULT '[]',       -- JSON list of order numbers
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX customers_last ON customers (last_at DESC);
CREATE INDEX customers_status_last ON customers (status, last_at DESC);

-- Every message, in and out.
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  author TEXT NOT NULL,                    -- customer | bot | team | phone | event
  text TEXT NOT NULL DEFAULT '',
  extra TEXT NOT NULL DEFAULT '{}'         -- JSON: files and photos
);
CREATE INDEX messages_customer ON messages (customer_id, id);

-- Orders the bot took. The order number is the prefix from shop.config.json + (1000 + id).
CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  area TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  items TEXT NOT NULL,                     -- JSON: [{ title, quantity, unitPrice, lineTotal }]
  subtotal REAL NOT NULL,
  delivery REAL NOT NULL,
  total REAL NOT NULL
);

-- Phones and computers that get notifications from the inbox.
CREATE TABLE push_devices (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'all',        -- all | need
  created_at INTEGER NOT NULL
);
