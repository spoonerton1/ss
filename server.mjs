import http from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");
const dataDir = process.env.DATA_DIR || path.join(__dirname, "data");
const dataPath = path.join(dataDir, "data.json");
const backupDir = path.join(dataDir, "backups");
const port = Number(process.env.PORT || 4173);
const adminPassword = process.env.ADMIN_PASSWORD || "sinsam1234";
const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const databaseUrl = process.env.DATABASE_URL || "";
const sessions = new Map();

const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".ico", "image/x-icon"],
]);

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}

function sendJson(res, status, body, headers = {}) {
  send(res, status, JSON.stringify(body), {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...headers,
  });
}

function parseCookies(req) {
  const cookie = req.headers.cookie || "";
  return Object.fromEntries(cookie.split(";").map((part) => {
    const [key, ...value] = part.trim().split("=");
    return [key, decodeURIComponent(value.join("=") || "")];
  }).filter(([key]) => key));
}

function sign(token) {
  return crypto.createHmac("sha256", sessionSecret).update(token).digest("hex");
}

function getSession(req) {
  const { gw_session: cookie } = parseCookies(req);
  if (!cookie) return null;
  const [token, signature] = cookie.split(".");
  if (!token || !signature || sign(token) !== signature) return null;
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session;
}

function requireAdmin(req, res) {
  if (getSession(req)) return true;
  sendJson(res, 401, { error: "Admin login is required." });
  return false;
}

async function readBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2_000_000) throw new Error("Request body is too large.");
  }
  return body ? JSON.parse(body) : {};
}

function cleanItem(input, existingId = null) {
  const parsedOrder = Number.parseInt(input.displayOrder ?? input.no ?? input.order ?? "", 10);
  return {
    id: existingId || input.id || crypto.randomUUID(),
    displayOrder: Number.isFinite(parsedOrder) && parsedOrder > 0 ? parsedOrder : null,
    opponentDeck: String(input.opponentDeck || "").trim(),
    myDeck: String(input.myDeck || "").trim(),
    skillOrder: String(input.skillOrder || "").trim(),
    itemSetting: String(input.itemSetting || "").trim(),
    speedStatus: String(input.speedStatus || "").trim(),
    detail: String(input.detail || "").trim(),
    updatedAt: input.updatedAt || new Date().toISOString(),
  };
}

function validateItem(item) {
  if (!item.opponentDeck) return "상대덱을 입력해 주세요.";
  if (!item.myDeck) return "내 덱을 입력해 주세요.";
  return null;
}

function itemOrder(item, index = 0) {
  const order = Number.parseInt(item.displayOrder ?? "", 10);
  return Number.isFinite(order) && order > 0 ? order : index + 1;
}

function normalizeOrders(items) {
  return items
    .sort((a, b) => itemOrder(a) - itemOrder(b))
    .map((item, index) => ({ ...item, displayOrder: index + 1 }));
}

function insertItemWithOrder(items, item) {
  const ordered = normalizeOrders(items);
  const target = Math.min(Math.max(itemOrder(item), 1), ordered.length + 1);
  ordered.splice(target - 1, 0, { ...item, displayOrder: target });
  return normalizeOrders(ordered);
}

function updateItemWithOrder(items, itemId, nextItem) {
  const ordered = normalizeOrders(items);
  const currentIndex = ordered.findIndex((item) => item.id === itemId);
  if (currentIndex === -1) return null;
  ordered.splice(currentIndex, 1);
  const target = Math.min(Math.max(itemOrder(nextItem), 1), ordered.length + 1);
  ordered.splice(target - 1, 0, { ...nextItem, displayOrder: target });
  return normalizeOrders(ordered);
}

function deleteItemWithOrder(items, itemId) {
  const nextItems = normalizeOrders(items).filter((item) => item.id !== itemId);
  if (nextItems.length === items.length) return null;
  return normalizeOrders(nextItems);
}

async function ensureDataFile() {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(backupDir, { recursive: true });
  try {
    await fs.access(dataPath);
  } catch {
    await fs.writeFile(dataPath, JSON.stringify({ updatedAt: new Date().toISOString(), items: [] }, null, 2), "utf8");
  }
}

async function createJsonStore() {
  await ensureDataFile();
  return {
    kind: "json",
    async readData() {
      const raw = await fs.readFile(dataPath, "utf8");
      const parsed = JSON.parse(raw);
      return {
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        items: Array.isArray(parsed.items) ? parsed.items : [],
      };
    },
    async writeData(nextData) {
      const current = await this.readData();
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      await fs.writeFile(path.join(backupDir, `data-${stamp}.json`), JSON.stringify(current, null, 2), "utf8");
      await fs.writeFile(dataPath, JSON.stringify({
        updatedAt: new Date().toISOString(),
        items: nextData.items,
      }, null, 2), "utf8");
    },
  };
}

async function createPostgresStore() {
  const { Pool } = await import("pg");
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: false },
  });

  await pool.query(`
    create table if not exists guild_items (
      id text primary key,
      opponent_deck text not null,
      my_deck text not null,
      skill_order text not null default '',
      item_setting text not null default '',
      speed_status text not null default '',
      detail text not null default '',
      updated_at timestamptz not null default now(),
      display_order integer,
      sort_order integer not null default 0
    )
  `);
  await pool.query("alter table guild_items add column if not exists display_order integer");

  const { rows: countRows } = await pool.query("select count(*)::int as count from guild_items");
  if (countRows[0].count === 0) {
    try {
      const raw = await fs.readFile(dataPath, "utf8");
      const parsed = JSON.parse(raw);
      const seedItems = Array.isArray(parsed.items) ? parsed.items : [];
      for (const [index, input] of seedItems.entries()) {
        const item = cleanItem(input, input.id);
        await pool.query(
          `insert into guild_items
            (id, display_order, opponent_deck, my_deck, skill_order, item_setting, speed_status, detail, updated_at, sort_order)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           on conflict (id) do nothing`,
          [item.id, item.displayOrder || index + 1, item.opponentDeck, item.myDeck, item.skillOrder, item.itemSetting, item.speedStatus, item.detail, item.updatedAt, index],
        );
      }
      if (seedItems.length) console.log(`Seeded ${seedItems.length} items into Postgres.`);
    } catch {
      console.log("No local seed data found for Postgres.");
    }
  }

  return {
    kind: "postgres",
    async readData() {
      const { rows } = await pool.query(`
        select id, display_order, opponent_deck, my_deck, skill_order, item_setting, speed_status, detail, updated_at
        from guild_items
        order by coalesce(display_order, sort_order + 1) asc, sort_order asc, updated_at desc
      `);
      const items = rows.map((row) => ({
        id: row.id,
        displayOrder: row.display_order,
        opponentDeck: row.opponent_deck,
        myDeck: row.my_deck,
        skillOrder: row.skill_order,
        itemSetting: row.item_setting,
        speedStatus: row.speed_status,
        detail: row.detail,
        updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
      }));
      const updatedAt = items.reduce((latest, item) => item.updatedAt > latest ? item.updatedAt : latest, new Date(0).toISOString());
      return { updatedAt, items };
    },
    async writeData(nextData) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query("delete from guild_items");
        for (const [index, input] of nextData.items.entries()) {
          const item = cleanItem(input, input.id);
          await client.query(
            `insert into guild_items
              (id, display_order, opponent_deck, my_deck, skill_order, item_setting, speed_status, detail, updated_at, sort_order)
             values ($1,$2,$3,$4,$5,$6,$7,$8,now(),$9)`,
            [item.id, item.displayOrder || index + 1, item.opponentDeck, item.myDeck, item.skillOrder, item.itemSetting, item.speedStatus, item.detail, index],
          );
        }
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

const store = databaseUrl ? await createPostgresStore() : await createJsonStore();
console.log(`Storage mode: ${store.kind}`);

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/items") {
    return sendJson(res, 200, await store.readData());
  }

  if (req.method === "GET" && url.pathname === "/api/me") {
    return sendJson(res, 200, { admin: Boolean(getSession(req)) });
  }

  if (req.method === "POST" && url.pathname === "/api/login") {
    const body = await readBody(req);
    if (String(body.password || "") !== adminPassword) {
      return sendJson(res, 403, { error: "비밀번호가 맞지 않습니다." });
    }
    const token = crypto.randomBytes(24).toString("hex");
    sessions.set(token, { createdAt: Date.now(), expiresAt: Date.now() + 1000 * 60 * 60 * 12 });
    return sendJson(res, 200, { ok: true }, {
      "set-cookie": `gw_session=${token}.${sign(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200`,
    });
  }

  if (req.method === "POST" && url.pathname === "/api/logout") {
    const { gw_session: cookie } = parseCookies(req);
    const token = cookie?.split(".")[0];
    if (token) sessions.delete(token);
    return sendJson(res, 200, { ok: true }, {
      "set-cookie": "gw_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
    });
  }

  if (req.method === "POST" && url.pathname === "/api/items") {
    if (!requireAdmin(req, res)) return;
    const data = await store.readData();
    const item = cleanItem(await readBody(req));
    const error = validateItem(item);
    if (error) return sendJson(res, 400, { error });
    data.items = insertItemWithOrder(data.items, item);
    await store.writeData(data);
    return sendJson(res, 201, item);
  }

  const itemMatch = url.pathname.match(/^\/api\/items\/([^/]+)$/);
  if (itemMatch && req.method === "PUT") {
    if (!requireAdmin(req, res)) return;
    const data = await store.readData();
    const index = data.items.findIndex((item) => item.id === itemMatch[1]);
    if (index === -1) return sendJson(res, 404, { error: "항목을 찾지 못했습니다." });
    const item = cleanItem(await readBody(req), data.items[index].id);
    const error = validateItem(item);
    if (error) return sendJson(res, 400, { error });
    const nextItems = updateItemWithOrder(data.items, data.items[index].id, item);
    if (!nextItems) return sendJson(res, 404, { error: "항목을 찾지 못했습니다." });
    data.items = nextItems;
    await store.writeData(data);
    return sendJson(res, 200, item);
  }

  if (itemMatch && req.method === "DELETE") {
    if (!requireAdmin(req, res)) return;
    const data = await store.readData();
    const nextItems = deleteItemWithOrder(data.items, itemMatch[1]);
    if (!nextItems) return sendJson(res, 404, { error: "항목을 찾지 못했습니다." });
    await store.writeData({ items: nextItems });
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "GET" && url.pathname === "/api/export") {
    if (!requireAdmin(req, res)) return;
    const data = await store.readData();
    return send(res, 200, JSON.stringify(data, null, 2), {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="guild-war-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    });
  }

  if (req.method === "POST" && url.pathname === "/api/import") {
    if (!requireAdmin(req, res)) return;
    const body = await readBody(req);
    const items = Array.isArray(body.items) ? body.items.map((item) => cleanItem(item, item.id)) : null;
    if (!items) return sendJson(res, 400, { error: "items 배열이 있는 JSON 파일만 가져올 수 있습니다." });
    const invalid = items.find(validateItem);
    if (invalid) return sendJson(res, 400, { error: invalid });
    const orderedItems = normalizeOrders(items);
    await store.writeData({ items: orderedItems });
    return sendJson(res, 200, { ok: true, count: orderedItems.length });
  }

  sendJson(res, 404, { error: "API를 찾지 못했습니다." });
}

async function serveStatic(req, res, url) {
  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  const safePath = path.normalize(decodeURIComponent(requested)).replace(/^(\.\.[/\\])+/, "");
  let filePath = path.join(publicDir, safePath);
  if (!filePath.startsWith(publicDir)) return send(res, 403, "Forbidden");

  try {
    let stat;
    try {
      stat = await fs.stat(filePath);
    } catch (error) {
      if (!path.extname(filePath)) {
        filePath = `${filePath}.html`;
        stat = await fs.stat(filePath);
      } else {
        throw error;
      }
    }
    if (stat.isDirectory()) filePath = path.join(filePath, "index.html");
    const ext = path.extname(filePath);
    const body = await fs.readFile(filePath);
    send(res, 200, body, {
      "content-type": mimeTypes.get(ext) || "application/octet-stream",
      "cache-control": ext === ".html" ? "no-store" : "public, max-age=300",
    });
  } catch {
    const body = await fs.readFile(path.join(publicDir, "index.html"));
    send(res, 200, body, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  }
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    return await serveStatic(req, res, url);
  } catch (error) {
    console.error(error);
    sendJson(res, 500, { error: "서버 오류가 발생했습니다." });
  }
}).listen(port, () => {
  console.log(`Sinsam guild war site running at http://localhost:${port}`);
  console.log(`Admin page: http://localhost:${port}/admin`);
  console.log(`Default admin password: ${adminPassword}`);
});
