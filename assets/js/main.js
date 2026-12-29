import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  addDoc,
  deleteDoc,
  updateDoc,
  increment,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ================= 你的 Firebase 設定 =================
const firebaseConfig = {
  apiKey: "AIzaSyDxUqagRcMiYB306BwQRAvHeHkba_nUUX8",
  authDomain: "wujing-5ebdb.firebaseapp.com",
  projectId: "wujing-5ebdb",
  storageBucket: "wujing-5ebdb.firebasestorage.app",
  messagingSenderId: "183625484027",
  appId: "1:183625484027:web:105e211cce63e6ad8d525e",
  measurementId: "G-HBEPGTP3Q0"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ================= 工具函式 =================
const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", String.fromCharCode(38) + "amp;")
    .replaceAll("<", String.fromCharCode(38) + "lt;")
    .replaceAll(">", String.fromCharCode(38) + "gt;")
    .replaceAll('"', String.fromCharCode(38) + "quot;");
}
function showToast(msg) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add("hidden"), 2400);
}

// 圖片自動壓縮轉 Base64（免 Storage，確保小於 Firestore 1MB 限制）
function compressImageToBase64(file, maxWidth = 1000, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("讀取圖片失敗"));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error("圖片格式不支援"));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let { width, height } = img;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// ================= 狀態 =================
let isOwner = false;
let profileData = {
  name: "ArtFolio",
  title: "插畫師",
  tagline: "歡迎來到我的作品集空間",
  bio: "登入後即可點擊「編輯個人介紹」更新你的自我介紹與社群連結。",
  avatar: "https://api.dicebear.com/9.x/notionists/svg?seed=ArtFolio",
  tags: [],
  links: { pixiv: "", twitter: "", instagram: "", commission: "" },
  cheers: 0
};
let categories = [];
let artworks = [];
let filteredArtworks = [];
let activeCategory = "all";
let currentArtworkId = null;

// ================= 身分驗證監聽 =================
onAuthStateChanged(auth, (user) => {
  isOwner = !!user;
  $("adminControls")?.classList.toggle("hidden", !isOwner);
  $("loginBtn")?.classList.toggle("hidden", isOwner);
  $("editProfileBtn")?.classList.toggle("hidden", !isOwner);
  $("manageCategoryBtn")?.classList.toggle("hidden", !isOwner);
  $("emptyAddBtn")?.classList.toggle("hidden", !isOwner);
  $("modalDeleteBtn")?.classList.toggle("hidden", !isOwner);
  renderCategories();
  renderGallery();
  if (currentArtworkId) loadComments(currentArtworkId);
});

// ================= 初始化載入 =================
async function init() {
  if ($("footerYear")) $("footerYear").textContent = new Date().getFullYear();
  await Promise.all([loadProfile(), loadCategories(), loadArtworks()]);

  // 支援網址 ?art=ID 直接開啟作品燈箱
  const params = new URLSearchParams(window.location.search);
  const artId = params.get("art");
  if (artId && artworks.some((a) => a.id === artId)) {
    openDetailModal(artId);
  }
}

// 載入個人介紹
async function loadProfile() {
  try {
    const snap = await getDoc(doc(db, "settings", "profile"));
    if (snap.exists()) {
      profileData = { ...profileData, ...snap.data() };
    }
  } catch (err) {
    console.error("載入個人資料失敗:", err);
  }
  renderProfile();
}

function renderProfile() {
  if ($("profileAvatar")) $("profileAvatar").src = profileData.avatar || "https://api.dicebear.com/9.x/notionists/svg?seed=ArtFolio";
  if ($("profileName")) $("profileName").textContent = profileData.name || "ArtFolio";
  if ($("profileTitle")) {
    $("profileTitle").textContent = profileData.title || "";
    $("profileTitle").classList.toggle("hidden", !profileData.title);
  }
  if ($("profileTagline")) {
    $("profileTagline").textContent = profileData.tagline || "";
    $("profileTagline").classList.toggle("hidden", !profileData.tagline);
  }
  if ($("profileBio")) $("profileBio").textContent = profileData.bio || "";
  if ($("cheerCount")) $("cheerCount").textContent = profileData.cheers || 0;

  const tagsEl = $("profileTags");
  if (tagsEl) {
    const tags = Array.isArray(profileData.tags) ? profileData.tags : [];
    tagsEl.innerHTML = tags
      .map((t) => `<span class="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-600 text-xs">#${escapeHtml(t)}</span>`)
      .join("");
  }

  const linksEl = $("profileLinks");
  if (linksEl) {
    const links = profileData.links || {};
    const items = [
      { key: "pixiv", label: "Pixiv" },
      { key: "twitter", label: "X" },
      { key: "instagram", label: "IG" },
      { key: "commission", label: "委託" }
    ];
    linksEl.innerHTML = items
      .filter((i) => links[i.key])
      .map(
        (i) =>
          `<a href="${escapeHtml(links[i.key])}" target="_blank" rel="noopener noreferrer"
            class="px-3 py-1.5 rounded-full border border-stone-200 bg-white text-stone-700 text-xs font-medium hover:bg-stone-100 transition">${i.label}</a>`
      )
      .join("");
  }
}

// 載入分類
async function loadCategories() {
  try {
    const q = query(collection(db, "categories"), orderBy("createdAt", "asc"));
    const snap = await getDocs(q);
    categories = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    const snap = await getDocs(collection(db, "categories"));
    categories = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  renderCategories();
  renderCategorySelect();
  renderCategoryManageList();
}

function renderCategories() {
  const container = $("categoryTabs");
  if (!container) return;
  const allBtn = `<button onclick="selectCategory('all')" class="shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
    activeCategory === "all"
      ? "bg-stone-900 text-white"
      : "bg-white border border-stone-200 text-stone-600 hover:bg-stone-100"
  }">全部</button>`;

  const btns = categories
    .map(
      (c) => `<button onclick="selectCategory('${c.id}')" class="shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
        activeCategory === c.id
          ? "bg-stone-900 text-white"
          : "bg-white border border-stone-200 text-stone-600 hover:bg-stone-100"
      }">${escapeHtml(c.name)}</button>`
    )
    .join("");

  container.innerHTML = allBtn + btns;
}

function renderCategorySelect() {
  const sel = $("artCategory");
  if (!sel) return;
  sel.innerHTML =
    `<option value="">未分類</option>` +
    categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
}

function renderCategoryManageList() {
  const list = $("categoryManageList");
  if (!list) return;
  if (categories.length === 0) {
    list.innerHTML = `<li class="text-xs text-stone-400 text-center py-4">目前還沒有自訂分類</li>`;
    return;
  }
  list.innerHTML = categories
    .map(
      (c) => `<li class="flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50 border border-stone-200/80 text-sm">
        <span class="text-stone-700">${escapeHtml(c.name)}</span>
        <button onclick="deleteCategory('${c.id}')" class="text-xs text-rose-600 hover:underline">刪除</button>
      </li>`
    )
    .join("");
}

// 載入作品
async function loadArtworks() {
  try {
    const q = query(collection(db, "works"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    artworks = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    const snap = await getDocs(collection(db, "works"));
    artworks = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  applyFilters();
}

function getCategoryName(catId) {
  const c = categories.find((x) => x.id === catId);
  return c ? c.name : "未分類";
}

function renderGallery() {
  const grid = $("galleryGrid");
  const empty = $("emptyState");
  if (!grid || !empty) return;

  if (filteredArtworks.length === 0) {
    grid.innerHTML = "";
    empty.classList.remove("hidden");
    return;
  }

  empty.classList.add("hidden");
  grid.innerHTML = filteredArtworks
    .map((art) => {
      const catName = getCategoryName(art.categoryId);
      return `
        <article onclick="openDetailModal('${art.id}')" class="group break-inside-avoid mb-4 bg-white rounded-2xl overflow-hidden border border-stone-200/80 shadow-sm hover:shadow-md transition cursor-pointer">
          <div class="overflow-hidden bg-stone-100">
            <img src="${escapeHtml(art.imageUrl)}" alt="${escapeHtml(art.title)}" loading="lazy"
              class="w-full h-auto object-cover group-hover:scale-[1.03] transition duration-300" />
          </div>
          <div class="p-3.5">
            <div class="flex items-start justify-between gap-2">
              <h3 class="font-bold text-sm text-stone-900 truncate">${escapeHtml(art.title)}</h3>
              <span class="shrink-0 text-xs text-rose-500">♡ ${art.likes || 0}</span>
            </div>
            <p class="text-[11px] text-stone-500 mt-0.5">${escapeHtml(catName)}</p>
          </div>
        </article>
      `;
    })
    .join("");
}

// ================= 掛載到 window 的互動函式（供 HTML onclick 呼叫） =================

window.selectCategory = function (catId) {
  activeCategory = catId;
  renderCategories();
  applyFilters();
};

window.applyFilters = function () {
  const keyword = ($("searchInput")?.value || "").trim().toLowerCase();
  filteredArtworks = artworks.filter((art) => {
    const matchCat = activeCategory === "all" || art.categoryId === activeCategory;
    const matchText =
      !keyword ||
      (art.title || "").toLowerCase().includes(keyword) ||
      (art.desc || "").toLowerCase().includes(keyword);
    return matchCat && matchText;
  });
  renderGallery();
};

// 給繪師加油
window.handleCheer = async function () {
  const cheered = localStorage.getItem("artfolio_cheered");
  try {
    if (!cheered) {
      localStorage.setItem("artfolio_cheered", "1");
    }
    await setDoc(doc(db, "settings", "profile"), { cheers: increment(1) }, { merge: true });
    profileData.cheers = (profileData.cheers || 0) + 1;
    if ($("cheerCount")) $("cheerCount").textContent = profileData.cheers;
    showToast("謝謝你的加油應援！");
  } catch (err) {
    console.error(err);
    showToast("加油失敗，請稍後再試");
  }
};

// 登入 / 登出
window.openLoginModal = function () {
  $("loginError")?.classList.add("hidden");
  $("loginModal")?.classList.remove("hidden");
};
window.closeLoginModal = function () {
  $("loginModal")?.classList.add("hidden");
};
window.handleAdminLogin = async function (e) {
  e.preventDefault();
  const email = ($("loginEmailInput")?.value || "").trim();
  const password = $("loginPasswordInput")?.value || "";
  const errEl = $("loginError");
  const btn = $("loginSubmitBtn");
  if (btn) btn.disabled = true;
  errEl?.classList.add("hidden");
  try {
    await signInWithEmailAndPassword(auth, email, password);
    closeLoginModal();
    showToast("登入成功，歡迎回來！");
  } catch (err) {
    if (errEl) {
      errEl.textContent = "登入失敗：請確認 Email 與密碼是否正確";
      errEl.classList.remove("hidden");
    }
  } finally {
    if (btn) btn.disabled = false;
  }
};
window.handleLogout = async function () {
  await signOut(auth);
  showToast("已登出管理模式");
};

// 編輯個人介紹
let pendingAvatarBase64 = null;
window.openProfileModal = function () {
  pendingAvatarBase64 = null;
  if ($("editAvatarPreview")) $("editAvatarPreview").src = profileData.avatar || "";
  if ($("editAvatarUrl")) $("editAvatarUrl").value = (profileData.avatar || "").startsWith("data:") ? "" : (profileData.avatar || "");
  if ($("editAvatarFile")) $("editAvatarFile").value = "";
  if ($("editName")) $("editName").value = profileData.name || "";
  if ($("editTitle")) $("editTitle").value = profileData.title || "";
  if ($("editTagline")) $("editTagline").value = profileData.tagline || "";
  if ($("editBio")) $("editBio").value = profileData.bio || "";
  if ($("editTags")) $("editTags").value = Array.isArray(profileData.tags) ? profileData.tags.join(", ") : "";
  const links = profileData.links || {};
  if ($("editPixiv")) $("editPixiv").value = links.pixiv || "";
  if ($("editTwitter")) $("editTwitter").value = links.twitter || "";
  if ($("editInstagram")) $("editInstagram").value = links.instagram || "";
  if ($("editCommission")) $("editCommission").value = links.commission || "";
  $("profileModal")?.classList.remove("hidden");
};
window.closeProfileModal = function () {
  $("profileModal")?.classList.add("hidden");
};
window.previewProfileAvatarUrl = function (url) {
  if (url && $("editAvatarPreview")) {
    pendingAvatarBase64 = null;
    $("editAvatarPreview").src = url;
  }
};
window.handleLocalAvatarSelect = async function (e) {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    pendingAvatarBase64 = await compressImageToBase64(file, 400, 0.8);
    if ($("editAvatarPreview")) $("editAvatarPreview").src = pendingAvatarBase64;
  } catch (err) {
    showToast("圖片處理失敗：" + err.message);
  }
};
window.handleSaveProfile = async function (e) {
  e.preventDefault();
  if (!isOwner) return;
  const btn = $("saveProfileBtn");
  if (btn) btn.disabled = true;
  try {
    const avatarUrlInput = ($("editAvatarUrl")?.value || "").trim();
    const avatar = pendingAvatarBase64 || avatarUrlInput || profileData.avatar;
    const tags = ($("editTags")?.value || "")
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const payload = {
      name: ($("editName")?.value || "").trim(),
      title: ($("editTitle")?.value || "").trim(),
      tagline: ($("editTagline")?.value || "").trim(),
      bio: ($("editBio")?.value || "").trim(),
      avatar,
      tags,
      links: {
        pixiv: ($("editPixiv")?.value || "").trim(),
        twitter: ($("editTwitter")?.value || "").trim(),
        instagram: ($("editInstagram")?.value || "").trim(),
        commission: ($("editCommission")?.value || "").trim()
      }
    };
    await setDoc(doc(db, "settings", "profile"), payload, { merge: true });
    profileData = { ...profileData, ...payload };
    renderProfile();
    closeProfileModal();
    showToast("個人介紹已更新至雲端！");
  } catch (err) {
    showToast("儲存失敗：" + err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
};

// 分類管理
window.openCategoryModal = function () {
  $("categoryError")?.classList.add("hidden");
  renderCategoryManageList();
  $("categoryModal")?.classList.remove("hidden");
};
window.closeCategoryModal = function () {
  $("categoryModal")?.classList.add("hidden");
};
window.handleAddCategory = async function (e) {
  e.preventDefault();
  if (!isOwner) return;
  const name = ($("newCategoryInput")?.value || "").trim();
  if (!name) return;
  try {
    await addDoc(collection(db, "categories"), { name, createdAt: serverTimestamp() });
    $("newCategoryInput").value = "";
    await loadCategories();
    showToast("已新增分類：" + name);
  } catch (err) {
    if ($("categoryError")) {
      $("categoryError").textContent = "新增失敗：" + err.message;
      $("categoryError").classList.remove("hidden");
    }
  }
};
window.deleteCategory = async function (catId) {
  if (!isOwner) return;
  if (!confirm("確定刪除此分類？原屬該分類的作品會移回未分類。")) return;
  try {
    await deleteDoc(doc(db, "categories", catId));
    if (activeCategory === catId) activeCategory = "all";
    await loadCategories();
    applyFilters();
    showToast("分類已刪除");
  } catch (err) {
    showToast("刪除失敗：" + err.message);
  }
};
window.quickAddCategory = async function () {
  if (!isOwner) return;
  const name = ($("quickCategoryInput")?.value || "").trim();
  if (!name) return;
  try {
    const ref = await addDoc(collection(db, "categories"), { name, createdAt: serverTimestamp() });
    $("quickCategoryInput").value = "";
    await loadCategories();
    if ($("artCategory")) $("artCategory").value = ref.id;
    showToast("已建立分類：" + name);
  } catch (err) {
    showToast("建立失敗：" + err.message);
  }
};

// 新增作品
let pendingArtBase64 = null;
window.openUploadModal = function () {
  pendingArtBase64 = null;
  if ($("artImageUrl")) $("artImageUrl").value = "";
  if ($("artImageFile")) $("artImageFile").value = "";
  if ($("uploadPreviewImg")) {
    $("uploadPreviewImg").src = "";
    $("uploadPreviewImg").classList.add("hidden");
  }
  if ($("artTitle")) $("artTitle").value = "";
  if ($("artDescription")) $("artDescription").value = "";
  renderCategorySelect();
  $("uploadModal")?.classList.remove("hidden");
};
window.closeUploadModal = function () {
  $("uploadModal")?.classList.add("hidden");
};
window.previewUploadImage = function (url) {
  const img = $("uploadPreviewImg");
  if (!img) return;
  if (url) {
    pendingArtBase64 = null;
    img.src = url;
    img.classList.remove("hidden");
  } else if (!pendingArtBase64) {
    img.classList.add("hidden");
  }
};
window.handleLocalArtSelect = async function (e) {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    pendingArtBase64 = await compressImageToBase64(file, 1000, 0.78);
    const img = $("uploadPreviewImg");
    if (img) {
      img.src = pendingArtBase64;
      img.classList.remove("hidden");
    }
  } catch (err) {
    showToast("圖片壓縮失敗：" + err.message);
  }
};
window.handleAddArtwork = async function (e) {
  e.preventDefault();
  if (!isOwner) return;
  const imageUrl = pendingArtBase64 || ($("artImageUrl")?.value || "").trim();
  if (!imageUrl) {
    showToast("請輸入圖片網址或選擇圖片檔案！");
    return;
  }
  const btn = $("uploadSubmitBtn");
  if (btn) btn.disabled = true;
  try {
    await addDoc(collection(db, "works"), {
      title: ($("artTitle")?.value || "").trim(),
      categoryId: $("artCategory")?.value || "",
      desc: ($("artDescription")?.value || "").trim(),
      imageUrl,
      likes: 0,
      createdAt: serverTimestamp()
    });
    closeUploadModal();
    await loadArtworks();
    showToast("作品已發佈至雲端！");
  } catch (err) {
    showToast("發佈失敗：" + err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
};

// 作品詳情燈箱
window.openDetailModal = function (artId) {
  const art = artworks.find((a) => a.id === artId);
  if (!art) return;
  currentArtworkId = artId;
  if ($("modalImage")) $("modalImage").src = art.imageUrl;
  if ($("modalCategory")) $("modalCategory").textContent = getCategoryName(art.categoryId);
  if ($("modalTitle")) $("modalTitle").textContent = art.title || "";
  if ($("modalDescription")) $("modalDescription").textContent = art.desc || "";
  updateModalLikeUI(art);
  $("modalDeleteBtn")?.classList.toggle("hidden", !isOwner);
  $("detailModal")?.classList.remove("hidden");
  loadComments(artId);
};
window.closeDetailModal = function () {
  $("detailModal")?.classList.add("hidden");
  currentArtworkId = null;
};
window.navigateArtwork = function (step) {
  if (!currentArtworkId || filteredArtworks.length === 0) return;
  const idx = filteredArtworks.findIndex((a) => a.id === currentArtworkId);
  if (idx === -1) return;
  const nextIdx = (idx + step + filteredArtworks.length) % filteredArtworks.length;
  openDetailModal(filteredArtworks[nextIdx].id);
};

function updateModalLikeUI(art) {
  const likedMap = JSON.parse(localStorage.getItem("artfolio_liked") || "{}");
  const isLiked = !!likedMap[art.id];
  if ($("modalLikeIcon")) $("modalLikeIcon").textContent = isLiked ? "♥" : "♡";
  if ($("modalLikeCount")) $("modalLikeCount").textContent = art.likes || 0;
}

window.toggleLikeCurrentArtwork = async function () {
  if (!currentArtworkId) return;
  const art = artworks.find((a) => a.id === currentArtworkId);
  if (!art) return;
  const likedMap = JSON.parse(localStorage.getItem("artfolio_liked") || "{}");
  if (likedMap[art.id]) {
    showToast("你已經按過愛心囉！");
    return;
  }
  likedMap[art.id] = true;
  localStorage.setItem("artfolio_liked", JSON.stringify(likedMap));
  await updateDoc(doc(db, "works", art.id), { likes: increment(1) });
  art.likes = (art.likes || 0) + 1;
  updateModalLikeUI(art);
  renderGallery();
};

window.copyShareLink = function () {
  if (!currentArtworkId) return;
  const url = `${window.location.origin}${window.location.pathname}?art=${currentArtworkId}`;
  navigator.clipboard.writeText(url).then(() => showToast("已複製作品分享連結！"));
};

window.deleteCurrentArtwork = async function () {
  if (!isOwner || !currentArtworkId) return;
  if (!confirm("確定要永久刪除這件作品嗎？")) return;
  await deleteDoc(doc(db, "works", currentArtworkId));
  closeDetailModal();
  await loadArtworks();
  showToast("作品已刪除");
};

// 單件作品的粉絲留言
async function loadComments(artId) {
  const list = $("modalCommentsList");
  if (!list) return;
  try {
    let docs = [];
    try {
      const q = query(collection(db, "comments"), orderBy("createdAt", "desc"));
      const snap = await getDocs(q);
      docs = snap.docs;
    } catch {
      const snap = await getDocs(collection(db, "comments"));
      docs = snap.docs;
    }
    const items = docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((c) => c.artworkId === artId);

    if (items.length === 0) {
      list.innerHTML = `<p class="text-xs text-stone-400">目前還沒有留言，快來搶頭香吧！</p>`;
      return;
    }
    list.innerHTML = items
      .map(
        (c) => `<div class="p-2.5 rounded-xl bg-stone-50 border border-stone-100">
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-xs text-stone-800">${escapeHtml(c.author || "訪客")}</span>
            ${
              isOwner
                ? `<button onclick="deleteComment('${c.id}')" class="text-[11px] text-rose-500 hover:underline">刪除</button>`
                : ""
            }
          </div>
          <p class="text-xs text-stone-600 mt-1">${escapeHtml(c.text || "")}</p>
        </div>`
      )
      .join("");
  } catch (err) {
    console.error("載入留言失敗:", err);
  }
}

window.handleAddComment = async function (e) {
  e.preventDefault();
  if (!currentArtworkId) return;
  const author = ($("commentAuthor")?.value || "").trim() || "訪客";
  const text = ($("commentText")?.value || "").trim();
  if (!text) return;
  try {
    await addDoc(collection(db, "comments"), {
      artworkId: currentArtworkId,
      author,
      text,
      createdAt: serverTimestamp()
    });
    $("commentText").value = "";
    await loadComments(currentArtworkId);
    showToast("留言已送出！");
  } catch (err) {
    showToast("留言失敗：" + err.message);
  }
};

window.deleteComment = async function (commentId) {
  if (!isOwner) return;
  await deleteDoc(doc(db, "comments", commentId));
  if (currentArtworkId) loadComments(currentArtworkId);
};

init();
