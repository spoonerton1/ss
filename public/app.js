const state = {
  items: [],
  filtered: [],
  search: "",
  opponent: "all",
  speed: "all",
  sort: "displayOrder",
};

const $ = (selector) => document.querySelector(selector);

function norm(value) {
  return String(value || "").toLowerCase().replace(/\s+/g, "");
}

function itemNo(item, index = 0) {
  return Number.isFinite(Number(item.displayOrder)) && Number(item.displayOrder) > 0
    ? Number(item.displayOrder)
    : index + 1;
}

function speedClass(value) {
  if (!value) return "empty";
  if (value.includes("선속")) return "need";
  if (value.includes("좋음")) return "good";
  if (value.toUpperCase() === "X") return "none";
  return "empty";
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[char]));
}

function uniqueValues(key) {
  return [...new Set(state.items.map((item) => item[key]).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "ko"));
}

function fillSelect(select, values, label) {
  select.innerHTML = `<option value="all">${label}</option>` + values.map((value) => (
    `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`
  )).join("");
}

async function loadItems() {
  const res = await fetch("/api/items");
  const data = await res.json();
  state.items = data.items || [];
  const updated = data.updatedAt ? new Date(data.updatedAt).toLocaleString("ko-KR") : "-";
  $("#updatedAt").textContent = `마지막 업데이트: ${updated}`;
  fillSelect($("#opponentFilter"), uniqueValues("opponentDeck"), "상대덱 전체");
  fillSelect($("#speedFilter"), uniqueValues("speedStatus"), "속공 전체");
  applyFilters();
}

function compareItems(a, b) {
  if (state.sort === "displayOrder") {
    const order = itemNo(a) - itemNo(b);
    if (order !== 0) return order;
  } else {
    const primary = String(a[state.sort] || "").localeCompare(String(b[state.sort] || ""), "ko");
    if (primary !== 0) return primary;
  }
  return String(a.myDeck || "").localeCompare(String(b.myDeck || ""), "ko");
}

function applyFilters() {
  const query = norm(state.search);
  state.filtered = state.items.filter((item) => {
    const haystack = norm(Object.values(item).join(" "));
    const matchSearch = !query || haystack.includes(query);
    const matchOpponent = state.opponent === "all" || item.opponentDeck === state.opponent;
    const matchSpeed = state.speed === "all" || item.speedStatus === state.speed;
    return matchSearch && matchOpponent && matchSpeed;
  }).sort(compareItems);
  render();
}

function render() {
  $("#resultCount").textContent = `${state.filtered.length}개 표시 / 전체 ${state.items.length}개`;
  const tbody = $("#itemsBody");
  const cards = $("#cards");
  tbody.innerHTML = "";
  cards.innerHTML = "";

  if (!state.filtered.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state">조건에 맞는 족보가 없습니다.</td></tr>`;
    cards.innerHTML = `<div class="empty-state">조건에 맞는 족보가 없습니다.</div>`;
    return;
  }

  tbody.innerHTML = state.filtered.map((item, index) => `
    <tr>
      <td class="num">${itemNo(item, index)}</td>
      <td class="center deck">${escapeHtml(item.opponentDeck)}</td>
      <td class="center deck">${escapeHtml(item.myDeck)}</td>
      <td class="center">${escapeHtml(item.skillOrder)}</td>
      <td class="long">${escapeHtml(item.itemSetting)}</td>
      <td class="center"><span class="pill ${speedClass(item.speedStatus)}">${escapeHtml(item.speedStatus || "미기재")}</span></td>
      <td class="long">${escapeHtml(item.detail)}</td>
    </tr>
  `).join("");

  cards.innerHTML = state.filtered.map((item, index) => `
    <article class="card">
      <div class="card-head">
        <h3>${itemNo(item, index)}. ${escapeHtml(item.opponentDeck)} → ${escapeHtml(item.myDeck)}</h3>
        <span class="pill ${speedClass(item.speedStatus)}">${escapeHtml(item.speedStatus || "미기재")}</span>
      </div>
      <div class="meta">
        <div><strong>스킬순서</strong> ${escapeHtml(item.skillOrder || "-")}</div>
        <div><strong>템세팅</strong> ${escapeHtml(item.itemSetting || "-")}</div>
        <div><strong>디테일</strong> ${escapeHtml(item.detail || "-")}</div>
      </div>
    </article>
  `).join("");
}

$("#searchInput").addEventListener("input", (event) => {
  state.search = event.target.value;
  applyFilters();
});

$("#opponentFilter").addEventListener("change", (event) => {
  state.opponent = event.target.value;
  applyFilters();
});

$("#speedFilter").addEventListener("change", (event) => {
  state.speed = event.target.value;
  applyFilters();
});

$("#sortSelect").addEventListener("change", (event) => {
  state.sort = event.target.value;
  applyFilters();
});

loadItems();
