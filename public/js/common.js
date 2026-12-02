// Super Agent Store — 公共工具
const API = {
  async get(path) {
    const res = await fetch(path, { headers: { 'Accept': 'application/json' } });
    return res.json();
  },
  async post(path, body) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return res.json();
  },
  async apiGet(path) { return this.get('/api' + path); },
  async apiPost(path, body) { return this.post('/api' + path, body); },
};

// 当前用户（全局）
let CURRENT_USER = null;

async function loadCurrentUser() {
  try {
    const data = await API.apiGet('/auth/me');
    CURRENT_USER = data.user;
    renderNav();
  } catch (e) {
    CURRENT_USER = null;
    renderNav();
  }
}

// Toast
function toast(msg, type = 'success') {
  const existing = document.getElementById('toast');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.id = 'toast';
  const colors = { success: 'bg-green-500/90', error: 'bg-red-500/90', info: 'bg-blue-500/90' };
  toast.className = `fixed top-6 left-1/2 -translate-x-1/2 ${colors[type]} text-white px-6 py-3 rounded-xl shadow-lg z-[9999] text-sm font-medium backdrop-blur-sm`;
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2500);
}

// 复制
async function copyText(text, msg = '已复制 ✅') {
  try {
    await navigator.clipboard.writeText(text);
    toast(msg, 'success');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast(msg, 'success');
  }
}

// 格式数字
function fmtNum(n) {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
  return String(n);
}

// 渲染导航栏（动态登录态）
function renderNav() {
  const el = document.getElementById('nav-placeholder');
  if (!el) return;
  const user = CURRENT_USER;
  const active = document.body.dataset.page || '';
  
  let rightSide;
  if (user) {
    rightSide = `
      <div class="flex items-center gap-2">
        <div class="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-agent-card border border-agent-border text-xs">
          <span class="text-gray-500">推荐码</span>
          <span class="font-mono text-agent-primary">${user.referral_code}</span>
        </div>
        <a href="/me" class="btn-secondary !px-4 !py-2 !text-sm">👤 ${user.username}</a>
        <button onclick="logout()" class="btn-ghost !px-3 !py-2 !text-sm" title="退出登录">🚪</button>
      </div>`;
  } else {
    rightSide = `
      <div class="flex items-center gap-2">
        <a href="/login" class="btn-ghost !px-4 !py-2 !text-sm">登录</a>
        <a href="/register" class="btn-primary !px-4 !py-2 !text-sm">注册</a>
      </div>`;
  }

  el.innerHTML = `
  <nav class="sticky top-0 z-50 bg-agent-bg/80 backdrop-blur-xl border-b border-agent-border">
    <div class="max-w-7xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between">
      <a href="/" class="flex items-center gap-2.5 group">
        <div class="w-9 h-9 rounded-lg bg-gradient-agent flex items-center justify-center shadow-lg shadow-indigo-500/30 group-hover:scale-110 transition-transform">
          <span class="text-lg">🤖</span>
        </div>
        <div>
          <div class="font-bold text-white leading-tight">Super Agent</div>
          <div class="text-[10px] text-gray-500 leading-tight tracking-wider">STORE</div>
        </div>
      </a>
      <div class="hidden md:flex items-center gap-8 text-sm">
        <a href="/" class="nav-link ${active === 'home' ? 'text-white' : ''}">首页</a>
        <a href="/plugins" class="nav-link ${active === 'plugins' ? 'text-white' : ''}">插件市场</a>
        <a href="/about" class="nav-link ${active === 'about' ? 'text-white' : ''}">开发者合作</a>
      </div>
      ${rightSide}
    </div>
  </nav>`;
}

async function logout() {
  await API.apiPost('/auth/logout');
  CURRENT_USER = null;
  toast('已退出登录');
  location.href = '/';
}

// Footer
function renderFooter() {
  const el = document.getElementById('footer-placeholder');
  if (!el) return;
  el.innerHTML = `
  <footer class="mt-20 border-t border-agent-border bg-agent-bg/50">
    <div class="max-w-7xl mx-auto px-4 md:px-6 py-12">
      <div class="grid grid-cols-2 md:grid-cols-4 gap-8 text-sm">
        <div class="col-span-2 md:col-span-1">
          <div class="flex items-center gap-2 mb-4">
            <div class="w-8 h-8 rounded-lg bg-gradient-agent flex items-center justify-center"><span>🤖</span></div>
            <div class="font-bold text-white">Super Agent Store</div>
          </div>
          <p class="text-gray-500 text-xs leading-relaxed">
            DeepSeek Harness 生态的一站式插件发现、安装与开发者变现平台。
          </p>
        </div>
        <div>
          <h4 class="text-gray-300 font-semibold mb-3">市场</h4>
          <ul class="space-y-2 text-gray-500">
            <li><a href="/" class="hover:text-agent-primary">首页</a></li>
            <li><a href="/plugins" class="hover:text-agent-primary">全部插件</a></li>
          </ul>
        </div>
        <div>
          <h4 class="text-gray-300 font-semibold mb-3">开发者</h4>
          <ul class="space-y-2 text-gray-500">
            <li><a href="/about" class="hover:text-agent-primary">入驻合作</a></li>
            <li><a href="/about" class="hover:text-agent-primary">DRM 保护</a></li>
          </ul>
        </div>
        <div>
          <h4 class="text-gray-300 font-semibold mb-3">社区</h4>
          <ul class="space-y-2 text-gray-500">
            <li><a href="/me" class="hover:text-agent-primary">推荐赚钱</a></li>
            <li><a href="/login" class="hover:text-agent-primary">登录</a></li>
          </ul>
        </div>
      </div>
      <div class="mt-10 pt-6 border-t border-agent-border text-center text-gray-600 text-xs">
        © 2026 Super Agent Store · 社区维护项目 · 与 DeepSeek AI 官方无关
      </div>
    </div>
  </footer>`;
}

// 插件卡片
function pluginCard(p) {
  return `
  <a href="/plugin/${p.id}" class="card block group" data-fav="${p.is_favorite ? '1' : '0'}">
    <div class="flex items-start gap-3 mb-3">
      <div class="w-11 h-11 rounded-lg bg-gradient-agent/20 border border-agent-primary/20 flex items-center justify-center text-2xl flex-shrink-0">
        ${p.preview || '📦'}
      </div>
      <div class="flex-1 min-w-0">
        <div class="font-semibold text-white group-hover:text-agent-primary transition-colors truncate">${p.name}</div>
        <div class="text-xs text-gray-500 mt-0.5 truncate">@${p.author}</div>
      </div>
    </div>
    <p class="text-gray-400 text-sm line-clamp-2 mb-3 leading-relaxed">${p.description}</p>
    <div class="flex items-center gap-2 flex-wrap">
      ${p.verified ? '<span class="badge-verified">✓ Verified</span>' : ''}
      ${p.active ? '<span class="badge-active">● Active</span>' : ''}
      <span class="text-xs text-gray-500">${p.category || ''}</span>
      <div class="ml-auto flex items-center gap-3 text-xs text-gray-500">
        <span>⭐ ${fmtNum(p.stars)}</span>
        <span>🍴 ${fmtNum(p.forks)}</span>
      </div>
    </div>
  </a>`;
}

// 启动
document.addEventListener('DOMContentLoaded', async () => {
  // 注入 CSS utility
  const style = document.createElement('style');
  style.textContent = `
    .line-clamp-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .scrollbar-hide::-webkit-scrollbar { display: none; }
    .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
  `;
  document.head.appendChild(style);

  renderFooter();
  await loadCurrentUser();
});

// 方便全局调用
window.API = API;
window.toast = toast;
window.copyText = copyText;
window.fmtNum = fmtNum;
window.CURRENT_USER = CURRENT_USER;
window.logout = logout;
