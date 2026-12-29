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

// ================= 工具：圖片自動壓縮轉 Base64（免 Storage） =================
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
        // 轉成 JPEG Base64，確保檔案小於 Firestore 1MB 限制
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve(dataUrl);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// ================= 狀態管理 =================
let isOwner = false;
let categories = [];
let works = [];
let currentCategory = "all";
let currentWorkId = null;

// ================= 常用 DOM 元素 helper =================
const $ = (id) => document.getElementById(id);

// ================= 身分驗證監聽 =================
onAuthStateChanged(auth, (user) => {
  isOwner = !!user;
  document.body.classList.toggle("is-owner", isOwner);
  const authBtn = $("authBtn") || document.querySelector("[data-auth-btn]");
  if (authBtn) {
    authBtn.textContent = isOwner ? "登出管理" : "本人登入";
  }
  renderCategories();
  renderWorks();
  loadComments();
});

// ================= 初始化載入資料 =================
async function init() {
  await loadProfile();
  await loadCategories();
  await loadWorks();
  await loadComments();
  bindEvents();
}

// 載入個人介紹
async function loadProfile() {
  try {
    const snap = await getDoc(doc(db, "settings", "profile"));
    if (snap.exists()) {
      const data = snap.data();
      if ($("artistName") && data.name) $("artistName").textContent = data.name;
      if ($("artistBio") && data.bio) $("artistBio").textContent = data.bio;
      if ($("artistAvatar") && data.avatar) $("artistAvatar").src = data.avatar;
      if ($("editName")) $("editName").value = data.name || "";
      if ($("editBio")) $("editBio").value = data.bio || "";
    }
  } catch (err) {
    console.error("載入個人資料失敗:", err);
  }
}

// 載入自訂分類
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
}

// 載入作品
async function loadWorks() {
  try {
    const q = query(collection(db, "works"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    works = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    const snap = await getDocs(collection(db, "works"));
    works = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  renderWorks();
}

// 載入留言板
async function loadComments() {
  const list = $("commentList");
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
    if (docs.length === 0) {
      list.innerHTML = `<p class="empty-hint">目前還沒有留言，快來留下一句加油應援吧！</p>`;
      return;
    }
    list.innerHTML = docs
      .map((d) => {
        const c = d.data();
        const dateStr = c.createdAt?.toDate
          ? c.createdAt.toDate().toLocaleString("zh-TW")
          : "";
        return `
          <div class="comment-item">
            <div class="comment-header">
              <strong>${escapeHtml(c.name || "匿名粉絲")}</strong>
              <span class="comment-date">${dateStr}</span>
              ${isOwner ? `<button class="btn-del-comment" data-id="${d.id}">刪除</button>` : ""}
            </div>
            <p class="comment-text">${escapeHtml(c.text || "")}</p>
          </div>
        `;
      })
      .join("");

    list.querySelectorAll(".btn-del-comment").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("確定要刪除這則留言嗎？")) return;
        await deleteDoc(doc(db, "comments", btn.dataset.id));
        loadComments();
      });
    });
  } catch (err) {
    console.error("載入留言失敗:", err);
  }
}

// ================= 畫面渲染 =================
function renderCategories() {
  const bar = $("categoryBar");
  if (!bar) return;
  const allBtn = `<button class="cat-btn ${currentCategory === "all" ? "active" : ""}" data-cat="all">全部作品</button>`;
  const catBtns = categories
    .map(
      (cat) => `
      <span class="cat-chip">
        <button class="cat-btn ${currentCategory === cat.id ? "active" : ""}" data-cat="${cat.id}">
          ${escapeHtml(cat.name)}
        </button>
        ${isOwner ? `<button class="cat-del" data-del-cat="${cat.id}" title="刪除分類">×</button>` : ""}
      </span>`
    )
    .join("");
  bar.innerHTML = allBtn + catBtns;

  bar.querySelectorAll(".cat-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentCategory = btn.dataset.cat;
      renderCategories();
      renderWorks();
    });
  });

  bar.querySelectorAll(".cat-del").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("確定要刪除此分類嗎？")) return;
      await deleteDoc(doc(db, "categories", btn.dataset.delCat));
      if (currentCategory === btn.dataset.delCat) currentCategory = "all";
      await loadCategories();
      renderWorks();
    });
  });
}

function renderCategorySelect() {
  const sel = $("workCategory");
  if (!sel) return;
  sel.innerHTML = categories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
    .join("");
}

function renderWorks() {
  const grid = $("galleryGrid");
  if (!grid) return;
  const filtered =
    currentCategory === "all"
      ? works
      : works.filter((w) => w.categoryId === currentCategory);

  if (filtered.length === 0) {
    grid.innerHTML = `<p class="empty-hint">這個分類目前還沒有作品喔。</p>`;
    return;
  }

  const likedMap = JSON.parse(localStorage.getItem("likedWorks") || "{}");

  grid.innerHTML = filtered
    .map((w) => {
      const cat = categories.find((c) => c.id === w.categoryId);
      const isLiked = !!likedMap[w.id];
      return `
        <article class="work-card" data-id="${w.id}">
          <div class="work-thumb">
            <img src="${w.imageUrl}" alt="${escapeHtml(w.title || "作品")}" loading="lazy" />
          </div>
          <div class="work-info">
            <h3>${escapeHtml(w.title || "未命名作品")}</h3>
            <span class="work-cat">${escapeHtml(cat ? cat.name : "未分類")}</span>
            <div class="work-actions">
              <button class="like-btn ${isLiked ? "liked" : ""}" data-like="${w.id}">
                ❤ <span>${w.likes || 0}</span>
              </button>
              ${isOwner ? `<button class="del-work-btn" data-del="${w.id}">刪除</button>` : ""}
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  // 點圖片開燈箱
  grid.querySelectorAll(".work-thumb img").forEach((img) => {
    img.addEventListener("click", (e) => {
      const id = e.target.closest(".work-card").dataset.id;
      openLightbox(id);
    });
  });

  // 按讚
  grid.querySelectorAll(".like-btn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const id = btn.dataset.like;
      const map = JSON.parse(localStorage.getItem("likedWorks") || "{}");
      if (map[id]) return;
      map[id] = true;
      localStorage.setItem("likedWorks", JSON.stringify(map));
      await updateDoc(doc(db, "works", id), { likes: increment(1) });
      const target = works.find((w) => w.id === id);
      if (target) target.likes = (target.likes || 0) + 1;
      renderWorks();
    });
  });

  // 刪除作品
  grid.querySelectorAll(".del-work-btn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!confirm("確定要刪除這件作品嗎？")) return;
      await deleteDoc(doc(db, "works", btn.dataset.del));
      await loadWorks();
    });
  });
}

function openLightbox(workId) {
  const work = works.find((w) => w.id === workId);
  if (!work) return;
  currentWorkId = workId;
  const modal = $("lightboxModal");
  if (!modal) return;
  if ($("lightboxImg")) $("lightboxImg").src = work.imageUrl;
  if ($("lightboxTitle")) $("lightboxTitle").textContent = work.title || "";
  if ($("lightboxDesc")) $("lightboxDesc").textContent = work.desc || "";
  modal.classList.add("open");
}

// ================= 事件綁定 =================
function bindEvents() {
  // 登入 / 登出按鈕
  const authBtn = $("authBtn");
  if (authBtn) {
    authBtn.addEventListener("click", async () => {
      if (isOwner) {
        await signOut(auth);
      } else if ($("loginModal")) {
        $("loginModal").classList.add("open");
      }
    });
  }

  // 關閉各種 Modal
  document.querySelectorAll("[data-close-modal],
