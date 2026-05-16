const base = process.env.BASE_URL || "http://localhost:4174";

function getCookie(headers) {
  const cookie = headers.get("set-cookie");
  return cookie?.split(";")[0] || "";
}

async function request(path, options = {}) {
  const res = await fetch(`${base}${path}`, options);
  const text = await res.text();
  const contentType = res.headers.get("content-type") || "";
  const body = contentType.includes("application/json") ? JSON.parse(text) : text;
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body)}`);
  return { res, body };
}

const home = await request("/");
const admin = await request("/admin");
const itemsBefore = await request("/api/items");
const login = await request("/api/login", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ password: "sinsam1234" }),
});
const cookie = getCookie(login.res.headers);

const created = await request("/api/items", {
  method: "POST",
  headers: { "content-type": "application/json", cookie },
  body: JSON.stringify({
    opponentDeck: "테스트상대",
    myDeck: "테스트내덱",
    skillOrder: "테1스2",
    itemSetting: "검증용 세팅",
    speedStatus: "X",
    detail: "검증 후 삭제",
  }),
});

await request(`/api/items/${created.body.id}`, {
  method: "DELETE",
  headers: { cookie },
});

const itemsAfter = await request("/api/items");

console.log(JSON.stringify({
  homeHasTitle: home.body.includes("산삼 길드 길드전 족보"),
  adminHasLogin: admin.body.includes("관리자 로그인"),
  initialCount: itemsBefore.body.items.length,
  created: created.body.opponentDeck,
  finalCount: itemsAfter.body.items.length,
}, null, 2));
