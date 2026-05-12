'use strict';

// SUPABASE_URL and SUPABASE_ANON_KEY are loaded from config.js (gitignored)
const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ── DOM refs ──────────────────────────────────────────────────────────────────
const authScreen     = document.getElementById('authScreen');
const appScreen      = document.getElementById('appScreen');
const authTitle      = document.getElementById('authTitle');
const authForm       = document.getElementById('authForm');
const emailInput     = document.getElementById('emailInput');
const passwordInput  = document.getElementById('passwordInput');
const authSubmitBtn  = document.getElementById('authSubmitBtn');
const authSwitchBtn  = document.getElementById('authSwitchBtn');
const authSwitchText = document.getElementById('authSwitchText');
const authError      = document.getElementById('authError');
const userEmail      = document.getElementById('userEmail');
const userAvatar     = document.getElementById('userAvatar');
const composeAvatar  = document.getElementById('composeAvatar');
const postInput      = document.getElementById('postInput');
const postBtn        = document.getElementById('postBtn');
const charCount      = document.getElementById('charCount');
const postsList      = document.getElementById('postsList');
const feedEmpty      = document.getElementById('feedEmpty');
const feedLoading    = document.getElementById('feedLoading');
const logoutBtn      = document.getElementById('logoutBtn');

// ── Auth mode toggle ──────────────────────────────────────────────────────────
let isLoginMode = true;

authSwitchBtn.addEventListener('click', () => {
  isLoginMode = !isLoginMode;
  if (isLoginMode) {
    authTitle.textContent = 'ログイン';
    authSubmitBtn.textContent = 'ログイン';
    authSwitchText.textContent = 'アカウントをお持ちでない方は';
    authSwitchBtn.textContent = '新規登録';
  } else {
    authTitle.textContent = '新規登録';
    authSubmitBtn.textContent = '登録する';
    authSwitchText.textContent = 'すでにアカウントをお持ちの方は';
    authSwitchBtn.textContent = 'ログイン';
  }
  hideAuthError();
});

// ── Auth form submit ──────────────────────────────────────────────────────────
authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAuthError();

  const email    = emailInput.value.trim();
  const password = passwordInput.value;

  authSubmitBtn.disabled = true;
  authSubmitBtn.textContent = '処理中...';

  try {
    let result;
    if (isLoginMode) {
      result = await supabase.auth.signInWithPassword({ email, password });
    } else {
      result = await supabase.auth.signUp({ email, password });
    }

    if (result.error) {
      showAuthError(translateError(result.error.message));
    } else if (!isLoginMode && result.data.user && !result.data.session) {
      showAuthError('確認メールを送信しました。メールを確認してからログインしてください。');
    }
  } catch {
    showAuthError('接続エラーが発生しました。もう一度お試しください。');
  } finally {
    authSubmitBtn.disabled = false;
    authSubmitBtn.textContent = isLoginMode ? 'ログイン' : '登録する';
  }
});

function showAuthError(msg) {
  authError.textContent = msg;
  authError.classList.remove('hidden');
}

function hideAuthError() {
  authError.classList.add('hidden');
}

function translateError(msg) {
  if (msg.includes('Invalid login credentials')) return 'メールアドレスまたはパスワードが正しくありません';
  if (msg.includes('Email not confirmed'))        return 'メールアドレスの確認が完了していません';
  if (msg.includes('User already registered'))    return 'このメールアドレスはすでに登録されています';
  if (msg.includes('Password should be'))         return 'パスワードは6文字以上で入力してください';
  return msg;
}

// ── Auth state listener ───────────────────────────────────────────────────────
supabase.auth.onAuthStateChange((_event, session) => {
  if (session) {
    showApp(session.user);
  } else {
    showAuth();
  }
});

function showApp(user) {
  authScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');

  const initial = (user.email || 'U')[0].toUpperCase();
  userEmail.textContent = user.email || '';
  userAvatar.textContent = initial;
  composeAvatar.textContent = initial;

  loadPosts();
  subscribeToNewPosts();
}

function showAuth() {
  appScreen.classList.add('hidden');
  authScreen.classList.remove('hidden');
  postsList.innerHTML = '';
  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
}

// ── Logout ────────────────────────────────────────────────────────────────────
logoutBtn.addEventListener('click', async () => {
  await supabase.auth.signOut();
});

// ── Compose: character count ──────────────────────────────────────────────────
postInput.addEventListener('input', () => {
  const remaining = 280 - postInput.value.length;
  charCount.textContent = remaining;
  charCount.className = 'char-count' + (remaining < 0 ? ' danger' : remaining < 20 ? ' warn' : '');
  postBtn.disabled = postInput.value.trim().length === 0 || remaining < 0;
});

// ── Post submit ───────────────────────────────────────────────────────────────
postBtn.addEventListener('click', async () => {
  const content = postInput.value.trim();
  if (!content) return;

  postBtn.disabled = true;

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const { error } = await supabase.from('posts').insert({
    user_id: user.id,
    content,
    user_email: user.email,
  });

  if (!error) {
    postInput.value = '';
    charCount.textContent = '280';
    charCount.className = 'char-count';
  }

  postBtn.disabled = false;
});

// ── Load posts ────────────────────────────────────────────────────────────────
async function loadPosts() {
  feedLoading.style.display = 'flex';
  feedEmpty.classList.add('hidden');
  postsList.innerHTML = '';

  const { data, error } = await supabase
    .from('posts')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);

  feedLoading.style.display = 'none';

  if (error || !data || data.length === 0) {
    feedEmpty.classList.remove('hidden');
    return;
  }

  data.forEach(post => prependPost(post, false));
}

function prependPost(post, animate) {
  feedEmpty.classList.add('hidden');

  const el = document.createElement('div');
  el.className = 'post-item';
  if (animate) el.style.animation = 'fadeIn 0.25s ease';

  const initial = (post.user_email || 'U')[0].toUpperCase();
  const username = (post.user_email || 'ユーザー').split('@')[0];
  const time = formatTime(post.created_at);

  el.innerHTML = `
    <div class="post-avatar">${initial}</div>
    <div class="post-body">
      <div class="post-header">
        <span class="post-username">${escapeHtml(username)}</span>
        <span class="post-time">${time}</span>
      </div>
      <div class="post-content">${escapeHtml(post.content)}</div>
    </div>
  `;

  postsList.insertBefore(el, postsList.firstChild);
}

// ── Realtime subscription ─────────────────────────────────────────────────────
let realtimeChannel = null;

function subscribeToNewPosts() {
  if (realtimeChannel) supabase.removeChannel(realtimeChannel);

  realtimeChannel = supabase
    .channel('posts-feed')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts' }, (payload) => {
      prependPost(payload.new, true);
    })
    .subscribe();
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function formatTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  const now  = new Date();
  const diff = Math.floor((now - date) / 1000);

  if (diff < 60)   return `${diff}秒前`;
  if (diff < 3600) return `${Math.floor(diff / 60)}分前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}時間前`;

  return date.toLocaleDateString('ja-JP', { month: 'short', day: 'numeric' });
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
