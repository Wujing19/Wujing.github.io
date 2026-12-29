const STORAGE_KEYS = {
  PROFILE: 'artfolio_profile_v2',
  CATEGORIES: 'artfolio_categories_v2',
  ARTWORKS: 'artfolio_artworks_v2',
  LIKES: 'artfolio_likes_v2',
  PASSWORD: 'artfolio_admin_password_v2',
  CHEERS: 'artfolio_cheers_v2',
};

const DEFAULT_PROFILE = {
  avatar: 'https://api.dicebear.com/9.x/notionists/svg?seed=ArtFolio',
  name: '未命名繪師',
  title: '自由插畫家 / 概念美術',
  tagline: '「用光影與色彩，紀錄日常裡的微光。」',
  bio: '歡迎來到我的個人創作空間！這裡存放著我的插畫作品與設定紀錄，歡迎瀏覽、按讚或留言跟我交流。',
  tags: ['原創插畫', '角色設計'],
  links: { pixiv: '', twitter: '', instagram: '', commission: '' },
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

// 狀態
let isAdmin = false;
let adminPassword = localStorage.getItem(STORAGE_KEYS.PASSWORD) || 'art1234';
let profile = readJSON(STORAGE_KEYS.PROFILE, DEFAULT_PROFILE);
let categories = readJSON(STORAGE_KEYS.CATEGORIES, []);
let artworks = readJSON(STORAGE_KEYS.ARTWORKS, []);
let likedIds = readJSON(STORAGE_KEYS.LIKES, []);
let cheerCount = Number(localStorage.getItem(STORAGE_KEYS.CHEERS) || 0);

let currentCategory = '全部';
let filteredArtworks = [];
let currentModalId = null;
let pendingAvatarDataUrl = '';
let pendingArtDataUrl = '';

// 初始化
document.addEventListener('DOMContentLoaded', () => {
  const yearEl = document.getElementById('footerYear');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  renderRoleUI();
  renderProfile();
  renderCategories();
  applyFilters();

  // 鍵盤操作燈箱
  document.addEventListener('keydown', (e) => {
    const detailModal = document.getElementById('detailModal');
    if (detailModal.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeDetailModal();
    if (e.key === 'ArrowLeft') navigateArtwork(-1);
    if (e.key === 'ArrowRight') navigateArtwork(1);
  });
});

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add('hidden'), 2200);
}

// ================= 權限與角色 UI =================
function renderRoleUI() {
  document.getElementById('adminControls').classList.toggle('hidden', !isAdmin);
  document.getElementById('loginBtn').classList.toggle('hidden', isAdmin);
  document.getElementById('editProfileBtn').classList.toggle('hidden', !isAdmin);
  document.getElementById('manageCategoryBtn').classList.toggle('hidden', !isAdmin);
  document.getElementById('emptyAddBtn').classList.toggle('hidden', !isAdmin);
  document.getElementById('modalDeleteBtn').classList.toggle('hidden', !isAdmin);

  const emptyText = document.getElementById('emptyStateText');
  emptyText.textContent = isAdmin
    ? '目前尚未新增任何作品，點擊下方按鈕開始上傳吧！'
    : '繪師正在準備新作品中，敬請期待。';

  renderGallery();
  if (currentModalId) renderModalComments(artworks.find((a) => a.id === currentModalId));
}

function openLoginModal() {
  document.getElementById('loginPasswordInput').value = '';
  document.getElementById('loginError').classList.add('hidden');
  document.getElementById('loginModal').classList.remove('hidden');
}
function closeLoginModal() {
  document.getElementById('loginModal').classList.add('hidden');
}
function handleAdminLogin(e) {
  e.preventDefault();
  const input = document.getElementById('loginPasswordInput').value;
  const savedPw = localStorage.getItem(STORAGE_KEYS.PASSWORD) || adminPassword || 'art1234';
  if (input === savedPw) {
    isAdmin = true;
    closeLoginModal();
    renderRoleUI();
    showToast('已進入本人管理模式');
  } else {
    document.getElementById('loginError').classList.remove('hidden');
  }
}
function handleLogout() {
  isAdmin = false;
  renderRoleUI();
  showToast('已登出管理模式');
}

function openPasswordModal() {
  document.getElementById('oldPasswordInput').value = '';
  document.getElementById('newPasswordInput').value = '';
  document.getElementById('passwordError').classList.add('hidden');
  document.getElementById('passwordModal').classList.remove('hidden');
}
function closePasswordModal() {
  document.getElementById('passwordModal').classList.add('hidden');
}
function handleChangePassword(e) {
  e.preventDefault();
  const oldPw = document.getElementById('oldPasswordInput').value;
  const newPw = document.getElementById('newPasswordInput').value;
  const savedPw = localStorage.getItem(STORAGE_KEYS.PASSWORD) || adminPassword || 'art1234';
  const errEl = document.getElementById('passwordError');
  if (oldPw !== savedPw) {
    errEl.textContent = '目前密碼不正確。';
    errEl.classList.remove('hidden');
    return;
  }
  adminPassword = newPw;
  localStorage.setItem(STORAGE_KEYS.PASSWORD, newPw);
  closePasswordModal();
  showToast('管理密碼已更新');
}

// ================= 個人介紹 =================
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

function handleCheer() {
  cheerCount += 1;
  localStorage.setItem(STORAGE_KEYS.CHEERS, String(cheerCount));
  document.getElementById('cheerCount').textContent = cheerCount;
  showToast('謝謝你的加油應援！');
}

function openProfileModal() {
  pendingAvatarDataUrl = '';
  document.getElementById('editAvatarPreview').src = profile.avatar || DEFAULT_PROFILE.avatar;
  document.getElementById('editAvatarUrl').value = (profile.avatar || '').startsWith('data:') ? '' : (profile.avatar || '');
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
    pendingAvatarDataUrl = '';
    document.getElementById('editAvatarPreview').src = url;
  }
}
function handleLocalAvatarSelect(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    pendingAvatarDataUrl = ev.target.result;
    document.getElementById('editAvatarPreview').src = pendingAvatarDataUrl;
  };
  reader.readAsDataURL(file);
}
function handleSaveProfile(e) {
  e.preventDefault();
  const urlVal = document.getElementById('editAvatarUrl').value.trim();
  profile = {
    avatar: pendingAvatarDataUrl || urlVal || profile.avatar || DEFAULT_PROFILE.avatar,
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
  writeJSON(STORAGE_KEYS.PROFILE, profile);
  renderProfile();
  closeProfileModal();
  showToast('個人介紹已更新');
}

// ================= 自訂分類 =================
function renderCategories() {
  const allTabs = ['全部', ...categories];
  const hasUncategorized = artworks.some((a) => a.category === '未分類');
  if (hasUncategorized && !allTabs.includes('未分類')) allTabs.push('未分類');
  if (!allTabs.includes(currentCategory)) currentCategory = '全部';

  const tabsEl = document.getElementById('categoryTabs');
  tabsEl.innerHTML = allTabs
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
function handleAddCategory(e) {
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
  writeJSON(STORAGE_KEYS.CATEGORIES, categories);
  document.getElementById('newCategoryInput').value = '';
  renderCategories();
}
function quickAddCategory() {
  const val = document.getElementById('quickCategoryInput').value.trim();
  if (!val || val === '全部' || val === '未分類' || categories.includes(val)) return;
  categories.push(val);
  writeJSON(STORAGE_KEYS.CATEGORIES, categories);
  document.getElementById('quickCategoryInput').value = '';
  renderCategories();
  document.getElementById('artCategory').value = val;
  showToast(`已建立分類「${val}」`);
}
function renameCategory(idx) {
  const oldName = categories[idx];
  const next = prompt(`將「${oldName}」重新命名為：`, oldName);
  if (!next) return;
  const trimmed = next.trim();
  if (!trimmed || trimmed === oldName || trimmed === '全部' || trimmed === '未分類' || categories.includes(trimmed)) {
    showToast('名稱無效或已重複');
    return;
  }
  categories[idx] = trimmed;
  artworks = artworks.map((a) => (a.category === oldName ? { ...a, category: trimmed } : a));
  if (currentCategory === oldName) currentCategory = trimmed;
  writeJSON(STORAGE_KEYS.CATEGORIES, categories);
  writeJSON(STORAGE_KEYS.ARTWORKS, artworks);
  renderCategories();
  applyFilters();
}
function deleteCategory(idx) {
  const name = categories[idx];
  if (!confirm(`確定刪除分類「${name}」？原屬此分類的作品會移至「未分類」。`)) return;
  categories.splice(idx, 1);
  artworks = artworks.map((a) => (a.category === name ? { ...a, category: '未分類' } : a));
  if (currentCategory === name) currentCategory = '全部';
  writeJSON(STORAGE_KEYS.CATEGORIES, categories);
  writeJSON(STORAGE_KEYS.ARTWORKS, artworks);
  renderCategories();
  applyFilters();
}

// ================= 作品上傳與畫廊渲染 =================
function openUploadModal() {
  pendingArtDataUrl = '';
  document.getElementById('artImageUrl').value = '';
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
    pendingArtDataUrl = '';
    img.src = url;
    img.classList.remove('hidden');
  } else {
    img.classList.add('hidden');
  }
}
function handleLocalArtSelect(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    pendingArtDataUrl = ev.target.result;
    const img = document.getElementById('uploadPreviewImg');
    img.src = pendingArtDataUrl;
    img.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
}
function handleAddArtwork(e) {
  e.preventDefault();
  const imgSrc = pendingArtDataUrl || document.getElementById('artImageUrl').value.trim();
  if (!imgSrc) {
    showToast('請輸入圖片網址或選擇本地圖片');
    return;
  }
  const newArt = {
    id: 'art_' + Date.now(),
    title: document.getElementById('artTitle').value.trim(),
    category: document.getElementById('artCategory').value || '未分類',
    image: imgSrc,
    description: document.getElementById('artDescription').value.trim(),
    likes: 0,
    comments: [],
    createdAt: Date.now(),
  };
  artworks.unshift(newArt);
  writeJSON(STORAGE_KEYS.ARTWORKS, artworks);
  closeUploadModal();
  renderCategories();
  applyFilters();
  showToast('作品已發佈！');
}

function applyFilters() {
  const kw = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  filteredArtworks = artworks.filter((a) => {
    const matchCat = currentCategory === '全部' || a.category === currentCategory;
    const matchKw =
      !kw ||
      a.title.toLowerCase().includes(kw) ||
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
function toggleLikeById(id) {
  const art = artworks.find((a) => a.id === id);
  if (!art) return;
  const idx = likedIds.indexOf(id);
  if (idx >= 0) {
    likedIds.splice(idx, 1);
    art.likes = Math.max(0, (art.likes || 0) - 1);
  } else {
    likedIds.push(id);
    art.likes = (art.likes || 0) + 1;
  }
  writeJSON(STORAGE_KEYS.LIKES, likedIds);
  writeJSON(STORAGE_KEYS.ARTWORKS, artworks);
  renderGallery();
  if (currentModalId === id) {
    updateModalLikeUI(art);
    const icon = document.getElementById('modalLikeIcon');
    icon.classList.remove('heart-pop');
    void icon.offsetWidth;
    icon.classList.add('heart-pop');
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
function handleAddComment(e) {
  e.preventDefault();
  const art = artworks.find((a) => a.id === currentModalId);
  if (!art) return;
  const author = document.getElementById('commentAuthor').value.trim() || '訪客';
  const text = document.getElementById('commentText').value.trim();
  if (!text) return;
  art.comments = art.comments || [];
  art.comments.push({ id: 'c_' + Date.now(), author, text });
  writeJSON(STORAGE_KEYS.ARTWORKS, artworks);
  document.getElementById('commentText').value = '';
  renderModalComments(art);
}
function handleDeleteComment(artId, commentId) {
  const art = artworks.find((a) => a.id === artId);
  if (!art) return;
  art.comments = (art.comments || []).filter((c) => c.id !== commentId);
  writeJSON(STORAGE_KEYS.ARTWORKS, artworks);
  renderModalComments(art);
}
function deleteCurrentArtwork() {
  if (!currentModalId || !confirm('確定要刪除這件作品嗎？')) return;
  artworks = artworks.filter((a) => a.id !== currentModalId);
  writeJSON(STORAGE_KEYS.ARTWORKS, artworks);
  closeDetailModal();
  renderCategories();
  applyFilters();
  showToast('已刪除作品');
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
