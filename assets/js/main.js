import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  addDoc,
  query,
  orderBy,
  increment,
  arrayUnion,
  arrayRemove,
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-storage.js';

// ================= 請貼上你的 Firebase 設定 =================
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
const storage = getStorage(app);

// Firestore 集合與文件路徑
const SETTINGS_DOC = doc(db, 'site', 'settings');
const ARTWORKS_COL = collection(db, 'artworks');
const LIKES_KEY = 'artfolio_liked_ids_local';

const DEFAULT_PROFILE = {
  avatar: 'https://api.dicebear.com/9.x/notionists/svg?seed=ArtFolio',
  name: '未命名繪師',
  title: '自由插畫家 / 概念美術',
  tagline: '「用光影與色彩，紀錄日常裡的微光。」',
  bio: '歡迎來到我的個人創作空間！這裡存放著我的插畫作品與設定紀錄，歡迎瀏覽、按讚或留言跟我交流。',
  tags: ['原創插畫', '角色設計'],
  links: { pixiv: '', twitter: '', instagram: '', commission: '' },
};

// 狀態
let isAdmin = false;
let profile = { ...DEFAULT_PROFILE };
let categories = [];
let artworks = [];
let cheerCount = 0;
let likedIds = JSON.parse(localStorage.getItem(LIKES_KEY) || '[]');

let currentCategory = '全部';
let filteredArtworks = [];
let currentModalId = null;
let pendingAvatarFile = null;
let pendingArtFile = null;

// ================= 初始化與資料讀取 =================
document.addEventListener('DOMContentLoaded', async () => {
  const yearEl = document.getElementById('footerYear');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  onAuthStateChanged(auth, (user) => {
    isAdmin = !!user;
    renderRoleUI();
  });

  await Promise.all([loadSiteSettings(), loadArtworks()]);

  document.addEventListener('keydown', (e) => {
    const detailModal = document.getElementById('detailModal');
    if (detailModal.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeDetailModal();
    if (e.key === 'ArrowLeft') navigateArtwork(-1);
    if (e.key === 'ArrowRight') navigateArtwork(1);
  });
});

async function loadSiteSettings() {
  try {
    const snap = await getDoc(SETTINGS_DOC);
    if (snap.exists()) {
      const data = snap.data();
      profile = { ...DEFAULT_PROFILE, ...(data.profile || {}) };
      categories = Array.isArray(data.categories) ? data.categories : [];
      cheerCount = Number(data.cheerCount || 0);
    }
  } catch (err) {
    console.error('讀取網站設定失敗：', err);
    showToast('讀取雲端設定失敗，請檢查 Firebase 設定');
  }
  renderProfile();
  renderCategories();
}

async function loadArtworks() {
  try {
    const q = query(ARTWORKS_COL, orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    artworks = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.error('讀取作品失敗：', err);
    showToast('讀取雲端作品失敗');
  }
  renderCategories();
  applyFilters();
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add('hidden'), 2400);
}

async function uploadImageToStorage(file, folder) {
  const safeName = `${Date.now()}_${file.name.replace(/[^\w.-]/g, '_')}`;
  const storageRef = ref(storage, `${folder}/${safeName}`);
  await uploadBytes(storageRef, file);
  return await getDownloadURL(storageRef);
}

// ================= 權限與 Firebase 登入 =================
function renderRoleUI() {
  document.getElementById('adminControls').classList.toggle('hidden', !isAdmin);
  document.getElementById('loginBtn').classList.toggle('hidden', isAdmin);
  document.getElementById('editProfileBtn').classList.toggle('hidden', !isAdmin);
  document.getElementById('manageCategoryBtn').classList.toggle('hidden', !isAdmin);
  document.getElementById('emptyAddBtn').classList.toggle('hidden', !isAdmin);
  document.getElementById('modalDeleteBtn').classList.toggle('hidden', !isAdmin);

  document.getElementById('emptyStateText').textContent = isAdmin
    ? '目前尚未新增任何作品，點擊下方按鈕開始上傳吧！'
    : '繪師正在準備新作品中，敬請期待。';

  renderGallery();
  if (currentModalId) renderModalComments(artworks.find((a) => a.id === currentModalId));
}

function openLoginModal() {
  document.getElementById('loginError').classList.add('hidden');
  document.getElementById('loginModal').classList.remove('hidden');
}
function closeLoginModal() {
  document.getElementById('loginModal').classList.add('hidden');
}
async function handleAdminLogin(e) {
  e.preventDefault();
  const email = document.getElementById('loginEmailInput').value.trim();
  const password = document.getElementById('loginPasswordInput').value;
  const errEl = document.getElementById('loginError');
  const btn = document.getElementById('loginSubmitBtn');

  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = '登入中...';

  try {
    await signInWithEmailAndPassword(auth, email, password);
    closeLoginModal();
    showToast('已登入本人管理模式');
  } catch (err) {
    errEl.textContent = '帳號或密碼錯誤，請再試一次。';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = '登入';
  }
}
async function handleLogout() {
  await signOut(auth);
  showToast('已登出管理模式');
}

// ================= 個人介紹與應援 =================
function renderProfile() {
  document.getElementById('profileAvatar').src = profile.avatar || DEFAULT_PROFILE.avatar;
  document.getElementById('profileName').textContent = profile.name || '未命名繪師';
  document.getElementById('profileTitle').textContent = profile.title || '';
  document.getElementById('profileTagline').textContent = profile.tagline || '';
  document.getElementById('profileBio').textContent = profile.bio || '';
  document.getElementById('cheerCount').textContent = cheerCount;

  const tagsEl = document.getElementById('profileTags');
  tagsEl.innerHTML = (profile.tags || [])
    .filter(Boolean)
    .map((t) => `<span class="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-600 text-xs">#${escapeHtml(t)}</span>`)
    .join('');

  const linksEl = document.getElementById('profileLinks');
  const linkMap = [
    { key: 'pixiv', label: 'Pixiv' },
    { key: 'twitter', label: 'X (Twitter)' },
    { key: 'instagram', label: 'Instagram' },
    { key: 'commission', label: '委託頁面' },
  ];
  linksEl.innerHTML = linkMap
    .filter((item) => profile.links && profile.links[item.key])
    .map(
      (item) =>
        `<a href="${escapeHtml(profile.links[item.key])}" target="_blank" rel="noopener noreferrer" class="px-3.5 py-1.5 rounded-full border border-stone-200 bg-white text-stone-700 text-xs font-medium hover:bg-stone-100 transition">${item.label} ↗</a>`
    )
    .join('');
}

async function handleCheer() {
  cheerCount += 1;
  document.getElementById('cheerCount').textContent = cheerCount;
  try {
    await setDoc(SETTINGS_DOC, { cheerCount: increment(1) }, { merge: true });
    showToast('謝謝你的加油應援！');
  } catch {
    showToast('應援送出失敗');
  }
}

function openProfileModal() {
  pendingAvatarFile = null;
  document.getElementById('editAvatarFile').value = '';
  document.getElementById('editAvatarPreview').src = profile.avatar || DEFAULT_PROFILE.avatar;
  document.getElementById('editAvatarUrl').value = (profile.avatar || '').startsWith('http') ? profile.avatar : '';
  document.getElementById('editName').value = profile.name || '';
  document.getElementById('editTitle').value = profile.title || '';
  document.getElementById('editTagline').value = profile.tagline || '';
  document.getElementById('editBio').value = profile.bio || '';
  document.getElementById('editTags').value = (profile.tags || []).join(', ');
  document.getElementById('editPixiv').value = profile.links?.pixiv || '';
  document.getElementById('editTwitter').value = profile.links?.twitter || '';
  document.getElementById('editInstagram').value = profile.links?.instagram || '';
  document.getElementById('editCommission').value = profile.links?.commission || '';
  document.getElementById('profileModal').classList.remove('hidden');
}
function closeProfileModal() {
  document.getElementById('profileModal').classList.add('hidden');
}
function previewProfileAvatarUrl(url) {
  if (url) {
    pendingAvatarFile = null;
    document.getElementById('editAvatarPreview').src = url;
  }
}
function handleLocalAvatarSelect(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  pendingAvatarFile = file;
  document.getElementById('editAvatarPreview').src = URL.createObjectURL(file);
}
async function handleSaveProfile(e) {
  e.preventDefault();
  if (!isAdmin) return showToast('請先登入');

  const btn = document.getElementById('saveProfileBtn');
  btn.disabled = true;
  btn.textContent = '儲存中...';

  try {
    let avatarUrl = document.getElementById('editAvatarUrl').value.trim() || profile.avatar || DEFAULT_PROFILE.avatar;
    if (pendingAvatarFile) {
      avatarUrl = await uploadImageToStorage(pendingAvatarFile, 'avatars');
    }

    const updated = {
      avatar: avatarUrl,
      name: document.getElementById('editName').value.trim(),
      title: document.getElementById('editTitle').value.trim(),
      tagline: document.getElementById('editTagline').value.trim(),
      bio: document.getElementById('editBio').value.trim(),
      tags: document.getElementById('editTags').value.split(',').map((s) => s.trim()).filter(Boolean),
      links: {
        pixiv: document.getElementById('editPixiv').value.trim(),
        twitter: document.getElementById('editTwitter').value.trim(),
        instagram: document.getElementById('editInstagram').value.trim(),
        commission: document.getElementById('editCommission').value.trim(),
      },
    };

    await setDoc(SETTINGS_DOC, { profile: updated }, { merge: true });
    profile = updated;
    renderProfile();
    closeProfileModal();
    showToast('個人介紹已同步至雲端');
  } catch (err) {
    console.error(err);
    showToast('儲存失敗，請確認 Firebase 權限');
  } finally {
    btn.disabled = false;
    btn.textContent = '儲存至雲端';
  }
}

// ================= 自訂分類 =================
function renderCategories() {
  const allTabs = ['全部', ...categories];
  const hasUncategorized = artworks.some((a) => a.category === '未分類');
  if (hasUncategorized && !allTabs.includes('未分類')) allTabs.push('未分類');
  if (!allTabs.includes(currentCategory)) currentCategory = '全部';

  document.getElementById('categoryTabs').innerHTML = allTabs
    .map((cat) => {
      const active = cat === currentCategory;
      return `<button onclick="selectCategory('${escapeAttr(cat)}')" class="shrink-0 px-4 py-1.5 rounded-full text-sm font-medium transition ${
        active ? 'bg-stone-900 text-white' : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
      }">${escapeHtml(cat)}</button>`;
    })
    .join('');

  renderCategorySelect();
  renderCategoryManageList();
}
function selectCategory(cat) {
  currentCategory = cat;
  renderCategories();
  applyFilters();
}
function renderCategorySelect() {
  const select = document.getElementById('artCategory');
  if (!select) return;
  const opts = categories.length ? [...categories, '未分類'] : ['未分類'];
  select.innerHTML = opts.map((c) => `<option value="${escapeAttr(c)}">${escapeHtml(c)}</option>`).join('');
}
function openCategoryModal() {
  document.getElementById('categoryError').classList.add('hidden');
  document.getElementById('newCategoryInput').value = '';
  renderCategoryManageList();
  document.getElementById('categoryModal').classList.remove('hidden');
}
function closeCategoryModal() {
  document.getElementById('categoryModal').classList.add('hidden');
}
function renderCategoryManageList() {
  const list = document.getElementById('categoryManageList');
  if (!list) return;
  if (!categories.length) {
    list.innerHTML = '<li class="text-xs text-stone-400 text-center py-4">尚未建立任何自訂分類</li>';
    return;
  }
  list.innerHTML = categories
    .map(
      (cat, idx) => `
      <li class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-50 border border-stone-200">
        <span class="text-sm text-stone-800 truncate">${escapeHtml(cat)}</span>
        <div class="flex items-center gap-1.5 shrink-0">
          <button onclick="renameCategory(${idx})" class="text-xs px-2 py-1 rounded-lg text-stone-600 hover:bg-stone-200">重命名</button>
          <button onclick="deleteCategory(${idx})" class="text-xs px-2 py-1 rounded-lg text-rose-600 hover:bg-rose-100">刪除</button>
        </div>
      </li>`
    )
    .join('');
}
async function handleAddCategory(e) {
  e.preventDefault();
  const val = document.getElementById('newCategoryInput').value.trim();
  const err = document.getElementById('categoryError');
  if (!val || val === '全部' || val === '未分類') {
    err.textContent = '此名稱為保留字或空白，請換一個名稱。';
    err.classList.remove('hidden');
    return;
  }
  if (categories.includes(val)) {
    err.textContent = '分類已存在。';
    err.classList.remove('hidden');
    return;
  }
  err.classList.add('hidden');
  categories.push(val);
  await setDoc(SETTINGS_DOC, { categories }, { merge: true });
  document.getElementById('newCategoryInput').value = '';
  renderCategories();
}
async function quickAddCategory() {
  const val = document.getElementById('quickCategoryInput').value.trim();
  if (!val || val === '全部' || val === '未分類' || categories.includes(val)) return;
  categories.push(val);
  await setDoc(SETTINGS_DOC, { categories }, { merge: true });
  document.getElementById('quickCategoryInput').value = '';
  renderCategories();
  document.getElementById('artCategory').value = val;
  showToast(`已建立分類「${val}」`);
}
async function renameCategory(idx) {
  const oldName = categories[idx];
  const next = prompt(`將「${oldName}」重新命名為：`, oldName);
  if (!next) return;
  const trimmed = next.trim();
  if (!trimmed || trimmed === oldName || trimmed === '全部' || trimmed === '未分類' || categories.includes(trimmed)) {
    showToast('名稱無效或已重複');
    return;
  }
  categories[idx] = trimmed;
  await setDoc(SETTINGS_DOC, { categories }, { merge: true });
  const targets = artworks.filter((a) => a.category === oldName);
  await Promise.all(targets.map((a) => updateDoc(doc(db, 'artworks', a.id), { category: trimmed })));
  artworks = artworks.map((a) => (a.category === oldName ? { ...a, category: trimmed } : a));
  if (currentCategory === oldName) currentCategory = trimmed;
  renderCategories();
  applyFilters();
}
async function deleteCategory(idx) {
  const name = categories[idx];
  if (!confirm(`確定刪除分類「${name}」？原屬此分類的作品會移至「未分類」。`)) return;
  categories.splice(idx, 1);
  await setDoc(SETTINGS_DOC, { categories }, { merge: true });
  const targets = artworks.filter((a) => a.category === name);
  await Promise.all(targets.map((a) => updateDoc(doc(db, 'artworks', a.id), { category: '未分類' })));
  artworks = artworks.map((a) => (a.category === name ? { ...a, category: '未分類' } : a));
  if (currentCategory === name) currentCategory = '全部';
  renderCategories();
  applyFilters();
}

// ================= 作品上傳與畫廊渲染 =================
function openUploadModal() {
  pendingArtFile = null;
  document.getElementById('artImageUrl').value = '';
  document.getElementById('artImageFile').value = '';
  document.getElementById('artTitle').value = '';
  document.getElementById('artDescription').value = '';
  document.getElementById('quickCategoryInput').value = '';
  document.getElementById('uploadPreviewImg').classList.add('hidden');
  renderCategorySelect();
  document.getElementById('uploadModal').classList.remove('hidden');
}
function closeUploadModal() {
  document.getElementById('uploadModal').classList.add('hidden');
}
function previewUploadImage(url) {
  const img = document.getElementById('uploadPreviewImg');
  if (url) {
    pendingArtFile = null;
    img.src = url;
    img.classList.remove('hidden');
  } else {
    img.classList.add('hidden');
  }
}
function handleLocalArtSelect(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  pendingArtFile = file;
  const img = document.getElementById('uploadPreviewImg');
  img.src = URL.createObjectURL(file);
  img.classList.remove('hidden');
}
async function handleAddArtwork(e) {
  e.preventDefault();
  if (!isAdmin) return showToast('請先登入');

  const btn = document.getElementById('uploadSubmitBtn');
  const urlVal = document.getElementById('artImageUrl').value.trim();
  if (!pendingArtFile && !urlVal) {
    showToast('請輸入圖片網址或選擇要上傳的圖片');
    return;
  }

  btn.disabled = true;
  btn.textContent = '上傳中...';

  try {
    let finalImageUrl = urlVal;
    if (pendingArtFile) {
      finalImageUrl = await uploadImageToStorage(pendingArtFile, 'artworks');
    }

    const payload = {
      title: document.getElementById('artTitle').value.trim(),
      category: document.getElementById('artCategory').value || '未分類',
      image: finalImageUrl,
      description: document.getElementById('artDescription').value.trim(),
      likes: 0,
      comments: [],
      createdAt: Date.now(),
    };

    const docRef = await addDoc(ARTWORKS_COL, payload);
    artworks.unshift({ id: docRef.id, ...payload });
    closeUploadModal();
    renderCategories();
    applyFilters();
    showToast('作品已發佈至雲端！');
  } catch (err) {
    console.error(err);
    showToast('上傳失敗，請確認 Firebase Storage 權限');
  } finally {
    btn.disabled = false;
    btn.textContent = '發佈作品';
  }
}

function applyFilters() {
  const kw = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  filteredArtworks = artworks.filter((a) => {
    const matchCat = currentCategory === '全部' || a.category === currentCategory;
    const matchKw =
      !kw ||
      (a.title || '').toLowerCase().includes(kw) ||
      (a.description || '').toLowerCase().includes(kw) ||
      (a.category || '').toLowerCase().includes(kw);
    return matchCat && matchKw;
  });
  renderGallery();
}

function renderGallery() {
  const grid = document.getElementById('galleryGrid');
  const empty = document.getElementById('emptyState');
  if (!grid || !empty) return;

  if (!filteredArtworks.length) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');
  grid.innerHTML = filteredArtworks
    .map((art) => {
      const liked = likedIds.includes(art.id);
      return `
      <article class="masonry-item group bg-white rounded-2xl overflow-hidden border border-stone-200/80 shadow-sm hover:shadow-md transition cursor-pointer animate-fade-in" onclick="openDetailModal('${art.id}')">
        <div class="overflow-hidden bg-stone-100">
          <img src="${escapeHtml(art.image)}" alt="${escapeHtml(art.title)}" class="w-full h-auto object-cover group-hover:scale-[1.02] transition duration-300" loading="lazy" />
        </div>
        <div class="p-3.5 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <h3 class="text-sm font-semibold text-stone-900 truncate">${escapeHtml(art.title)}</h3>
            <span class="text-[11px] text-stone-400">${escapeHtml(art.category || '未分類')}</span>
          </div>
          <button onclick="event.stopPropagation(); toggleLikeById('${art.id}')" class="shrink-0 inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full ${liked ? 'bg-rose-50 text-rose-600' : 'bg-stone-100 text-stone-500 hover:text-rose-500'} transition">
            <span>${liked ? '♥' : '♡'}</span>
            <span>${art.likes || 0}</span>
          </button>
        </div>
      </article>`;
    })
    .join('');
}

// ================= 詳情燈箱、按讚、留言 =================
function openDetailModal(id) {
  const art = artworks.find((a) => a.id === id);
  if (!art) return;
  currentModalId = id;
  document.getElementById('modalImage').src = art.image;
  document.getElementById('modalCategory').textContent = art.category || '未分類';
  document.getElementById('modalTitle').textContent = art.title;
  document.getElementById('modalDescription').textContent = art.description || '暫無作品說明。';
  updateModalLikeUI(art);
  renderModalComments(art);
  document.getElementById('modalDeleteBtn').classList.toggle('hidden', !isAdmin);
  document.getElementById('detailModal').classList.remove('hidden');
}
function closeDetailModal() {
  currentModalId = null;
  document.getElementById('detailModal').classList.add('hidden');
}
function navigateArtwork(step) {
  if (!filteredArtworks.length || !currentModalId) return;
  const idx = filteredArtworks.findIndex((a) => a.id === currentModalId);
  if (idx === -1) return;
  const nextIdx = (idx + step + filteredArtworks.length) % filteredArtworks.length;
  openDetailModal(filteredArtworks[nextIdx].id);
}

function updateModalLikeUI(art) {
  const liked = likedIds.includes(art.id);
  document.getElementById('modalLikeIcon').textContent = liked ? '♥' : '♡';
  document.getElementById('modalLikeCount').textContent = art.likes || 0;
}
async function toggleLikeById(id) {
  const art = artworks.find((a) => a.id === id);
  if (!art) return;
  const idx = likedIds.indexOf(id);
  const delta = idx >= 0 ? -1 : 1;

  if (idx >= 0) likedIds.splice(idx, 1);
  else likedIds.push(id);
  art.likes = Math.max(0, (art.likes || 0) + delta);
  localStorage.setItem(LIKES_KEY, JSON.stringify(likedIds));
  renderGallery();

  if (currentModalId === id) {
    updateModalLikeUI(art);
    const icon = document.getElementById('modalLikeIcon');
    icon.classList.remove('heart-pop');
    void icon.offsetWidth;
    icon.classList.add('heart-pop');
  }

  try {
    await updateDoc(doc(db, 'artworks', id), { likes: increment(delta) });
  } catch (err) {
    console.error(err);
  }
}
function toggleLikeCurrentArtwork() {
  if (currentModalId) toggleLikeById(currentModalId);
}
function copyShareLink() {
  navigator.clipboard?.writeText(window.location.href).then(() => showToast('已複製頁面連結！'));
}

function renderModalComments(art) {
  const list = document.getElementById('modalCommentsList');
  if (!list || !art) return;
  const comments = art.comments || [];
  if (!comments.length) {
    list.innerHTML = '<p class="text-xs text-stone-400 py-4 text-center">還沒有留言，搶先留言吧！</p>';
    return;
  }
  list.innerHTML = comments
    .map(
      (c) => `
      <div class="p-2.5 rounded-xl bg-stone-50 border border-stone-100 flex justify-between gap-2">
        <div class="min-w-0">
          <div class="text-xs font-semibold text-stone-700">${escapeHtml(c.author || '訪客')}</div>
          <div class="text-xs text-stone-600 mt-0.5 break-words">${escapeHtml(c.text)}</div>
        </div>
        ${isAdmin ? `<button onclick="handleDeleteComment('${art.id}', '${c.id}')" class="shrink-0 text-[11px] text-rose-500 hover:underline self-start">刪除</button>` : ''}
      </div>`
    )
    .join('');
}
async function handleAddComment(e) {
  e.preventDefault();
  const art = artworks.find((a) => a.id === currentModalId);
  if (!art) return;
  const author = document.getElementById('commentAuthor').value.trim() || '訪客';
  const text = document.getElementById('commentText').value.trim();
  if (!text) return;

  const newComment = { id: 'c_' + Date.now(), author, text };
  art.comments = art.comments || [];
  art.comments.push(newComment);
  document.getElementById('commentText').value = '';
  renderModalComments(art);

  try {
    await updateDoc(doc(db, 'artworks', art.id), { comments: arrayUnion(newComment) });
  } catch (err) {
    console.error(err);
    showToast('留言送出失敗');
  }
}
async function handleDeleteComment(artId, commentId) {
  const art = artworks.find((a) => a.id === artId);
  if (!art) return;
  const target = (art.comments || []).find((c) => c.id === commentId);
  if (!target) return;
  art.comments = art.comments.filter((c) => c.id !== commentId);
  renderModalComments(art);
  try {
    await updateDoc(doc(db, 'artworks', artId), { comments: arrayRemove(target) });
  } catch (err) {
    console.error(err);
  }
}
async function deleteCurrentArtwork() {
  if (!isAdmin || !currentModalId || !confirm('確定要刪除這件作品嗎？')) return;
  const id = currentModalId;
  try {
    await deleteDoc(doc(db, 'artworks', id));
    artworks = artworks.filter((a) => a.id !== id);
    closeDetailModal();
    renderCategories();
    applyFilters();
    showToast('已從雲端刪除作品');
  } catch (err) {
    console.error(err);
    showToast('刪除失敗');
  }
}

// ================= XSS 防護工具 =================
function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}
function escapeAttr(str) {
  return String(str || '').replace(/'/g, "\\'");
}

// 因為使用了 type="module"，把 HTML inline onclick 會用到的函式掛回 window
Object.assign(window, {
  openLoginModal,
  closeLoginModal,
  handleAdminLogin,
  handleLogout,
  openProfileModal,
  closeProfileModal,
  previewProfileAvatarUrl,
  handleLocalAvatarSelect,
  handleSaveProfile,
  handleCheer,
  selectCategory,
  openCategoryModal,
  closeCategoryModal,
  handleAddCategory,
  quickAddCategory,
  renameCategory,
  deleteCategory,
  openUploadModal,
  closeUploadModal,
  previewUploadImage,
  handleLocalArtSelect,
  handleAddArtwork,
  applyFilters,
  openDetailModal,
  closeDetailModal,
  navigateArtwork,
  toggleLikeById,
  toggleLikeCurrentArtwork,
  copyShareLink,
  handleAddComment,
  handleDeleteComment,
  deleteCurrentArtwork,
});
