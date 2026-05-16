const adminState = {
  items: [],
  editingId: null,
  search: "",
};

const $ = (selector) => document.querySelector(selector);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[char]));
}

function norm(value) {
  return String(value || "").toLowerCase().replace(/\s+/g, "");
}

function itemNo(item, index = 0) {
  return Number.isFinite(Number(item.displayOrder)) && Number(item.displayOrder) > 0
    ? Number(item.displayOrder)
    : index + 1;
}

function showNotice(message, ok = false) {
  const notice = $("#notice");
  notice.textContent = message || "";
  notice.style.color = ok ? "#0f766e" : "#b91c1c";
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "content-type": "application/json; charset=utf-8", ...(options.headers || {}) },
    ...options,
  });
  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await res.json() : await res.text();
  if (!res.ok) throw new Error(data.error || "요청 처리 중 오류가 발생했습니다.");
  return data;
}

async function checkSession() {
  const me = await api("/api/me");
  $("#loginPanel").hidden = me.admin;
  $("#adminPanel").hidden = !me.admin;
  if (me.admin) await loadItems();
}

async function loadItems() {
  const data = await api("/api/items");
  adminState.items = (data.items || []).sort((a, b) => itemNo(a) - itemNo(b));
  renderRows();
}

function formToItem() {
  return {
    displayOrder: $("#displayOrder").value,
    opponentDeck: $("#opponentDeck").value,
    myDeck: $("#myDeck").value,
    skillOrder: $("#skillOrder").value,
    itemSetting: $("#itemSetting").value,
    speedStatus: $("#speedStatus").value,
    detail: $("#detail").value,
  };
}

function fillForm(item) {
  $("#displayOrder").value = item?.displayOrder || "";
  $("#opponentDeck").value = item?.opponentDeck || "";
  $("#myDeck").value = item?.myDeck || "";
  $("#skillOrder").value = item?.skillOrder || "";
  $("#itemSetting").value = item?.itemSetting || "";
  $("#speedStatus").value = item?.speedStatus || "";
  $("#detail").value = item?.detail || "";
}

function resetForm() {
  adminState.editingId = null;
  fillForm({ displayOrder: nextDisplayOrder() });
  $("#formTitle").textContent = "새 족보 추가";
  $("#submitBtn").textContent = "추가";
  $("#cancelEditBtn").hidden = true;
}

function nextDisplayOrder() {
  const maxOrder = adminState.items.reduce((max, item, index) => Math.max(max, itemNo(item, index)), 0);
  return maxOrder + 1;
}

function filteredItems() {
  const query = norm(adminState.search);
  const rows = query
    ? adminState.items.filter((item) => norm(Object.values(item).join(" ")).includes(query))
    : adminState.items;
  return rows.sort((a, b) => itemNo(a) - itemNo(b));
}

function renderRows() {
  const rows = filteredItems();
  $("#adminCount").textContent = `${rows.length}개 표시 / 전체 ${adminState.items.length}개`;
  $("#adminBody").innerHTML = rows.length ? rows.map((item, index) => `
    <tr>
      <td class="num">${itemNo(item, index)}</td>
      <td class="center deck">${escapeHtml(item.opponentDeck)}</td>
      <td class="center deck">${escapeHtml(item.myDeck)}</td>
      <td class="center">${escapeHtml(item.skillOrder)}</td>
      <td class="long">${escapeHtml(item.itemSetting)}</td>
      <td class="center">${escapeHtml(item.speedStatus || "미기재")}</td>
      <td class="row-actions">
        <button class="btn ghost small" data-edit="${item.id}">수정</button>
        <button class="btn danger small" data-delete="${item.id}">삭제</button>
      </td>
    </tr>
  `).join("") : `<tr><td colspan="7" class="empty-state">표시할 항목이 없습니다.</td></tr>`;
}

$("#loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/login", {
      method: "POST",
      body: JSON.stringify({ password: $("#password").value }),
    });
    $("#password").value = "";
    showNotice("로그인했습니다.", true);
    await checkSession();
    resetForm();
  } catch (error) {
    showNotice(error.message);
  }
});

$("#itemForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const item = formToItem();
    if (adminState.editingId) {
      await api(`/api/items/${adminState.editingId}`, { method: "PUT", body: JSON.stringify(item) });
      showNotice("수정했습니다.", true);
    } else {
      await api("/api/items", { method: "POST", body: JSON.stringify(item) });
      showNotice("추가했습니다.", true);
    }
    await loadItems();
    resetForm();
  } catch (error) {
    showNotice(error.message);
  }
});

$("#cancelEditBtn").addEventListener("click", resetForm);

$("#adminBody").addEventListener("click", async (event) => {
  const editId = event.target.dataset.edit;
  const deleteId = event.target.dataset.delete;

  if (editId) {
    const item = adminState.items.find((entry) => entry.id === editId);
    if (!item) return;
    adminState.editingId = editId;
    fillForm(item);
    $("#formTitle").textContent = "족보 수정";
    $("#submitBtn").textContent = "수정 저장";
    $("#cancelEditBtn").hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (deleteId) {
    const item = adminState.items.find((entry) => entry.id === deleteId);
    const ok = confirm(`[${itemNo(item)}. ${item?.opponentDeck || ""} → ${item?.myDeck || ""}] 항목을 삭제할까요?`);
    if (!ok) return;
    try {
      await api(`/api/items/${deleteId}`, { method: "DELETE" });
      showNotice("삭제했습니다. 삭제 전 데이터는 backups 폴더에 보관됩니다.", true);
      await loadItems();
      resetForm();
    } catch (error) {
      showNotice(error.message);
    }
  }
});

$("#adminSearch").addEventListener("input", (event) => {
  adminState.search = event.target.value;
  renderRows();
});

$("#logoutBtn").addEventListener("click", async () => {
  await api("/api/logout", { method: "POST" });
  resetForm();
  await checkSession();
});

$("#exportBtn").addEventListener("click", () => {
  window.location.href = "/api/export";
});

$("#importInput").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  const ok = confirm("가져온 JSON으로 현재 족보 전체를 교체할까요? 현재 데이터는 먼저 백업됩니다.");
  if (!ok) return;
  try {
    const text = await file.text();
    const json = JSON.parse(text);
    const result = await api("/api/import", { method: "POST", body: JSON.stringify(json) });
    showNotice(`${result.count}개 항목을 가져왔습니다.`, true);
    await loadItems();
    resetForm();
  } catch (error) {
    showNotice(error.message);
  }
});

checkSession()
  .then(resetForm)
  .catch((error) => showNotice(error.message));
