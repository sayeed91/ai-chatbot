// The team's inbox in D1: customers, messages, orders and the devices that get notifications.

import type { ChannelName, FileRef } from "../channels/types.ts";
import type { Order } from "../shop/orders.ts";

/** need: a person must answer. bot: the bot has the chat. order: they ordered. done: closed. */
export type Status = "need" | "bot" | "order" | "done";
export const STATUSES: Status[] = ["need", "bot", "order", "done"];

/** Who wrote a message. phone: someone in Meta's own app. event: a note such as "Order DS-1001". */
export type Author = "customer" | "bot" | "team" | "phone" | "event";

export interface NewMessage {
  customerId: string;
  author: Author;
  text: string;
  files?: FileRef[];
  /** A picture on the web, such as a product photo. */
  photoUrl?: string;
  name?: string;
}

export interface Device {
  endpoint: string;
  p256dh: string;
  auth: string;
  mode: "all" | "need";
}

const PAGE = 60;

/** A condition on the customer id for one channel. */
const CHANNEL_FILTER: Record<ChannelName, string> = {
  whatsapp: "id GLOB '[0-9]*'",
  messenger: "id GLOB 'fb*'",
  instagram: "id GLOB 'ig*'",
  web: "id GLOB 'web*'",
};

export class InboxDatabase {
  private readonly db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  /** Saves a message and moves the customer to the top of the list. */
  async addMessage({ customerId, author, text, files = [], photoUrl, name = "" }: NewMessage): Promise<void> {
    const now = Date.now();
    const fromCustomer = author === "customer" ? 1 : 0;
    const isPhoto = photoUrl || files[0]?.kind === "image";
    const preview = (text || (isPhoto ? "[photo]" : "[file]")).slice(0, 160);
    const extra = JSON.stringify({ ...(files.length ? { files } : {}), ...(photoUrl ? { photoUrl } : {}) });
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO customers (id, name, first_at, last_at, last_author, last_text, unread, last_customer_at)
           VALUES (?1, ?2, ?3, ?3, ?4, ?5, ?6, ?6 * ?3)
           ON CONFLICT (id) DO UPDATE SET
             name = CASE WHEN customers.name = '' THEN excluded.name ELSE customers.name END,
             last_at = excluded.last_at, last_author = excluded.last_author, last_text = excluded.last_text,
             unread = CASE WHEN ?4 IN ('team', 'phone') THEN 0 ELSE customers.unread + ?6 END,
             last_customer_at = MAX(customers.last_customer_at, excluded.last_customer_at),
             status = CASE
               WHEN ?6 = 1 AND customers.status = 'done' THEN 'bot'
               WHEN ?4 IN ('team', 'phone') AND customers.status = 'need' THEN CASE WHEN customers.orders = '[]' THEN 'bot' ELSE 'order' END
               ELSE customers.status END,
             reason = CASE WHEN ?4 IN ('team', 'phone') THEN '' ELSE customers.reason END`,
        )
        .bind(customerId, name, now, author, preview, fromCustomer),
      this.db.prepare("INSERT INTO messages (customer_id, at, author, text, extra) VALUES (?, ?, ?, ?, ?)").bind(customerId, now, author, text, extra),
    ]);
  }

  async needsPerson(customerId: string, reason: string): Promise<void> {
    await this.db.prepare("UPDATE customers SET status = 'need', reason = ? WHERE id = ?").bind(reason.slice(0, 200), customerId).run();
  }

  async setStatus(customerId: string, status: Status): Promise<void> {
    await this.db.prepare("UPDATE customers SET status = ?, reason = '', unread = 0 WHERE id = ?").bind(status, customerId).run();
  }

  async setNote(customerId: string, note: string): Promise<void> {
    await this.db.prepare("UPDATE customers SET note = ? WHERE id = ?").bind(note.slice(0, 2000), customerId).run();
  }

  async markRead(customerId: string): Promise<void> {
    await this.db.prepare("UPDATE customers SET unread = 0 WHERE id = ?").bind(customerId).run();
  }

  /** Saves the order and returns its number. */
  async addOrder(customerId: string, order: Order, prefix: string): Promise<string> {
    const row = await this.db
      .prepare(
        `INSERT INTO orders (customer_id, at, name, phone, address, area, note, items, subtotal, delivery, total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(
        customerId, Date.now(), order.name, order.phone, order.address, order.area.name, order.note,
        JSON.stringify(order.lines), order.subtotal, order.delivery, order.total,
      )
      .first<{ id: number }>();
    const number = `${prefix}${1000 + row!.id}`;
    await this.db
      .prepare("UPDATE customers SET status = 'order', reason = '', orders = json_insert(orders, '$[#]', ?) WHERE id = ?")
      .bind(number, customerId)
      .run();
    return number;
  }

  async listOrders(prefix: string) {
    const { results } = await this.db.prepare("SELECT *, ? || (1000 + id) AS number FROM orders ORDER BY id DESC LIMIT 200").bind(prefix).all();
    return results;
  }

  async listCustomers(filter: { status?: Status; channel?: ChannelName; search?: string }) {
    const where: string[] = [];
    const values: string[] = [];
    if (filter.status) {
      where.push("status = ?");
      values.push(filter.status);
    }
    if (filter.channel) where.push(CHANNEL_FILTER[filter.channel]);
    if (filter.search) {
      where.push("(name LIKE ? OR id LIKE ? OR orders LIKE ? OR last_text LIKE ?)");
      values.push(...Array<string>(4).fill(`%${filter.search}%`));
    }
    const { results } = await this.db
      .prepare(`SELECT * FROM customers ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY last_at DESC LIMIT ${PAGE}`)
      .bind(...values)
      .all();
    return results;
  }

  async getCustomer(customerId: string) {
    return this.db.prepare("SELECT * FROM customers WHERE id = ?").bind(customerId).first();
  }

  async listMessages(customerId: string) {
    const { results } = await this.db
      .prepare("SELECT * FROM (SELECT * FROM messages WHERE customer_id = ? ORDER BY id DESC LIMIT 200) ORDER BY id")
      .bind(customerId)
      .all();
    return results;
  }

  /** How many chats have each status. */
  async countByStatus(): Promise<Record<string, number>> {
    const { results } = await this.db.prepare("SELECT status, COUNT(*) AS count FROM customers GROUP BY status").all<{ status: string; count: number }>();
    return Object.fromEntries(results.map((row) => [row.status, row.count]));
  }

  async saveDevice(device: Device): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO push_devices (endpoint, p256dh, auth, mode, created_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, mode = excluded.mode`,
      )
      .bind(device.endpoint, device.p256dh, device.auth, device.mode, Date.now())
      .run();
  }

  async removeDevice(endpoint: string): Promise<void> {
    await this.db.prepare("DELETE FROM push_devices WHERE endpoint = ?").bind(endpoint).run();
  }

  /** The devices to notify: all of them when it is urgent, otherwise those that want every message. */
  async listDevices(urgent: boolean): Promise<Device[]> {
    const { results } = await this.db.prepare(`SELECT * FROM push_devices ${urgent ? "" : "WHERE mode = 'all'"}`).all<Device>();
    return results;
  }
}
