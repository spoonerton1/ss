import { promises as fs } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";

const root = path.join(import.meta.dirname, "..");
const tempDataDir = await fs.mkdtemp(path.join(tmpdir(), "guild-order-test-"));
const seed = {
  updatedAt: new Date().toISOString(),
  items: [
    { id: "a", displayOrder: 1, opponentDeck: "A", myDeck: "A1", skillOrder: "", itemSetting: "", speedStatus: "", detail: "", updatedAt: new Date().toISOString() },
    { id: "b", displayOrder: 2, opponentDeck: "B", myDeck: "B1", skillOrder: "", itemSetting: "", speedStatus: "", detail: "", updatedAt: new Date().toISOString() },
    { id: "c", displayOrder: 3, opponentDeck: "C", myDeck: "C1", skillOrder: "", itemSetting: "", speedStatus: "", detail: "", updatedAt: new Date().toISOString() },
  ],
};
await fs.writeFile(path.join(tempDataDir, "data.json"), JSON.stringify(seed, null, 2), "utf8");

const port = 4191;
const server = spawn(process.execPath, ["server.mjs"], {
  cwd: root,
  env: { ...process.env, PORT: String(port), DATA_DIR: tempDataDir, ADMIN_PASSWORD: "testpass" },
  stdio: ["ignore", "pipe", "pipe"],
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("server did not start")), 8000);
  server.stdout.on("data", (chunk) => {
    if (String(chunk).includes(`localhost:${port}`)) {
      clearTimeout(timer);
      resolve();
    }
  });
  server.stderr.on("data", (chunk) => process.stderr.write(chunk));
});

const base = `http://localhost:${port}`;

async function req(pathname, options = {}) {
  const res = await fetch(`${base}${pathname}`, options);
  const text = await res.text();
  const body = res.headers.get("content-type")?.includes("application/json") ? JSON.parse(text) : text;
  if (!res.ok) throw new Error(`${res.status}: ${JSON.stringify(body)}`);
  return { res, body };
}

const login = await req("/api/login", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ password: "testpass" }),
});
const cookie = login.res.headers.get("set-cookie").split(";")[0];

const created = await req("/api/items", {
  method: "POST",
  headers: { "content-type": "application/json", cookie },
  body: JSON.stringify({ displayOrder: 1, opponentDeck: "NEW", myDeck: "N1" }),
});

let items = (await req("/api/items")).body.items;
const afterInsert = items.map((item) => `${item.displayOrder}:${item.opponentDeck}`);

await req(`/api/items/${created.body.id}`, {
  method: "PUT",
  headers: { "content-type": "application/json", cookie },
  body: JSON.stringify({ displayOrder: 3, opponentDeck: "NEW", myDeck: "N1" }),
});

items = (await req("/api/items")).body.items;
const afterMove = items.map((item) => `${item.displayOrder}:${item.opponentDeck}`);

server.kill();

console.log(JSON.stringify({ afterInsert, afterMove }, null, 2));
