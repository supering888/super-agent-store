// Super Agent Store — 通用逻辑
import { plugins, categories, ecosystemStats, formatNum, getCategoryName, getCategoryIcon, sortPlugins } from './data.js';

// 从 URL 获取推荐码并存储
(function initReferral() {
  const params = new URLSearchParams(window.location.search);
  const ref = params.get('ref');
  if (ref) {
    localStorage.setItem('saas_referral', ref);
    // 移除 URL 中的 ref 参数，保持干净
    const url = new URL(window.location.href);
    url.searchParams.delete('ref');
    window.history.replaceState({}, '', url.toString());
  }
})();

// 获取推荐码（优先从 localStorage，否则生成随机）
export function getReferralCode() {
  let code = localStorage.getItem('saas_my_code');
  if (!code) {
    code = 'SAAS-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    localStorage.setItem('saas_my_code', code);
  }
  return code;
}

// 生成带推荐码的分享链接
export function getShareUrl() {
  const code = getReferralCode();
  return `${window.location.origin}/?ref=${code}`;
}

// Toast 提示
export function showToast(msg, type = 'success') {
  const existing = document.getElementById('toast');
  if (existing) existing.remove();
  
  const toast = document.createElement('div');
  toast.id = 'toast';
  const colors = {
    success: 'bg-green-500/90',
    error: 'bg-red-500/90',
    info: 'bg-blue-500/90',
  };
  toast.className = `fixed top-6 left-1/2 -translate-x-1/2 ${colors[type]} text-white px-6 py-3 rounded-xl shadow-lg z-[9999] flex items-center gap-2 text-sm font-medium backdrop-blur-sm`;
  toast.innerHTML = `<span>${msg}</span>`;
  document.body.appendChild(toast);
  
  setTimeout(() => toast.remove(), 2500);
}

// 复制到剪贴板
export async function copyToClipboard(text, successMsg = '已复制到剪贴板 ✅') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg, 'success');
    return true;
  } catch (e) {
    // fallback
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast(successMsg, 'success');
    return true;
  }
}

// 渲染导航栏
export function renderNav(activePage = 'home') {
  const code = getReferralCode();
  return `
  <nav class="sticky top-0 z-50 bg-agent-bg/80 backdrop-blur-xl border-b border-agent-border">
    <div class="max-w-7xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between">
      <a href="index.html" class="flex items-center gap-2.5 group">
        <div class="w-9 h-9 rounded-lg bg-gradient-agent flex items-center justify-center shadow-lg shadow-indigo-500/30 group-hover:scale-110 transition-transform">
          <span class="text-lg">🤖</span>
        </div>
        <div>
          <div class="font-bold text-white leading-tight">Super Agent</div>
          <div class="text-[10px] text-gray-500 leading-tight tracking-wider">STORE</div>
        </div>
      </a>
      <div class="hidden md:flex items-center gap-8 text-sm">
        <a href="index.html" class="nav-link ${activePage === 'home' ? 'nav-link-active' : ''}">首页</a>
        <a href="plugins.html" class="nav-link ${activePage === 'plugins' ? 'nav-link-active' : ''}">插件市场</a>
        <a href="about.html" class="nav-link ${activePage === 'about' ? 'nav-link-active' : ''}">开发者合作</a>
      </div>
      <div class="flex items-center gap-3">
        <div class="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-agent-card border border-agent-border text-xs">
          <span class="text-gray-500">你的码</span>
          <span class="font-mono text-agent-primary">${code}</span>
        </div>
        <a href="me.html" class="btn-secondary !px-4 !py-2 !text-sm">
          <span>🎁</span><span class="hidden sm:inline ml-1">推荐赚钱</span>
        </a>
      </div>
    </div>
  </nav>`;
}

// 渲染 Footer
export function renderFooter() {
  return `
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
            <li><a href="index.html" class="hover:text-agent-primary">首页</a></li>
            <li><a href="plugins.html" class="hover:text-agent-primary">全部插件</a></li>
          </ul>
        </div>
        <div>
          <h4 class="text-gray-300 font-semibold mb-3">开发者</h4>
          <ul class="space-y-2 text-gray-500">
            <li><a href="about.html" class="hover:text-agent-primary">入驻合作</a></li>
            <li><a href="about.html" class="hover:text-agent-primary">DRM 保护</a></li>
            <li><a href="about.html" class="hover:text-agent-primary">分成体系</a></li>
          </ul>
        </div>
        <div>
          <h4 class="text-gray-300 font-semibold mb-3">社区</h4>
          <ul class="space-y-2 text-gray-500">
            <li><a href="https://github.com" target="_blank" class="hover:text-agent-primary">GitHub</a></li>
            <li><a href="me.html" class="hover:text-agent-primary">推荐赚钱</a></li>
          </ul>
        </div>
      </div>
      <div class="mt-10 pt-6 border-t border-agent-border text-center text-gray-600 text-xs">
        © 2026 Super Agent Store · 社区维护项目 · 与 DeepSeek AI 官方无关
      </div>
    </div>
  </footer>`;
}

// 渲染插件卡片
export function renderPluginCard(p, compact = false) {
  return `
  <a href="detail.html?id=${p.id}" class="card card-hover-glow block group">
    <div class="flex items-start gap-3 mb-3">
      <div class="w-11 h-11 rounded-lg bg-gradient-agent/20 border border-agent-primary/20 flex items-center justify-center text-2xl flex-shrink-0">
        ${p.preview || '📦'}
      </div>
      <div class="flex-1 min-w-0">
        <div class="font-semibold text-white group-hover:text-agent-primary transition-colors truncate">${p.name}</div>
        <div class="text-xs text-gray-500 mt-0.5 truncate">@${p.author}</div>
      </div>
    </div>
    ${!compact ? `<p class="text-gray-400 text-sm line-clamp-2 mb-3 leading-relaxed">${p.description}</p>` : ''}
    <div class="flex items-center gap-2 flex-wrap">
      ${p.verified ? '<span class="badge-verified">✓ Verified</span>' : ''}
      ${p.active ? '<span class="badge-active">● Active</span>' : ''}
      <span class="text-xs text-gray-500">${getCategoryIcon(p.category)} ${getCategoryName(p.category)}</span>
      <div class="ml-auto flex items-center gap-3 text-xs text-gray-500">
        <span>⭐ ${formatNum(p.stars)}</span>
        <span>🍴 ${formatNum(p.forks)}</span>
      </div>
    </div>
  </a>`;
}

// 渲染分类 Tabs
export function renderCategoryTabs(activeId = 'all') {
  return `
  <div class="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1 scrollbar-hide">
    ${categories.map(c => `
      <button data-cat="${c.id}" 
        class="tag-chip whitespace-nowrap ${activeId === c.id ? 'tag-chip-active' : ''}">
        ${c.icon} ${c.name} <span class="opacity-60 ml-1">${c.count}</span>
      </button>
    `).join('')}
  </div>`;
}

// 渲染安装步骤
export function renderInstallSteps() {
  return `
  <div class="grid grid-cols-4 gap-3">
    ${[
      { icon: '📋', title: '复制', desc: '点一键复制' },
      { icon: '💻', title: '打开终端', desc: 'DSH 底部终端' },
      { icon: '▶️', title: '粘贴执行', desc: '回车运行' },
      { icon: '🔄', title: '重启 DSH', desc: '插件生效' },
    ].map((s, i) => `
      <div class="text-center">
        <div class="w-12 h-12 rounded-full bg-agent-card border border-agent-border mx-auto flex items-center justify-center text-xl relative">
          ${s.icon}
          <span class="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-gradient-agent text-[10px] font-bold flex items-center justify-center">${i+1}</span>
        </div>
        <div class="text-xs font-medium text-gray-200 mt-2">${s.title}</div>
        <div class="text-[10px] text-gray-500 mt-0.5 leading-tight">${s.desc}</div>
      </div>
    `).join('')}
  </div>`;
}

// 初始化页面通用事件
export function initPage() {
  // 复制按钮统一处理
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-copy]');
    if (btn) {
      await copyToClipboard(btn.dataset.copy, btn.dataset.msg || '已复制 ✅');
    }
    const btn2 = e.target.closest('[data-copy-cmd]');
    if (btn2) {
      const cmd = btn2.dataset.copyCmd;
      await copyToClipboard(cmd, '安装命令已复制！打开 DSH 终端粘贴即可 ✅');
    }
  });

  // 分类筛选
  document.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-cat]');
    if (tab) {
      const catId = tab.dataset.cat;
      document.querySelectorAll('[data-cat]').forEach(t => {
        t.classList.toggle('tag-chip-active', t === tab);
      });
      const filtered = catId === 'all' ? plugins : plugins.filter(p => p.category === catId);
      const sorted = sortPlugins(filtered, window.__currentSort || 'stars');
      const grid = document.getElementById('plugin-grid');
      if (grid) grid.innerHTML = sorted.map(p => renderPluginCard(p)).join('');
      window.scrollTo({ top: document.getElementById('plugins')?.offsetTop - 100 || 0, behavior: 'smooth' });
    }

    const sortBtn = e.target.closest('[data-sort]');
    if (sortBtn) {
      window.__currentSort = sortBtn.dataset.sort;
      document.querySelectorAll('[data-sort]').forEach(b => {
        b.classList.toggle('bg-agent-primary', b === sortBtn);
        b.classList.toggle('text-white', b === sortBtn);
      });
      const filtered = document.querySelectorAll('[data-cat].tag-chip-active')[0];
      const catId = filtered?.dataset.cat || 'all';
      const list = catId === 'all' ? plugins : plugins.filter(p => p.category === catId);
      const sorted = sortPlugins(list, window.__currentSort);
      const grid = document.getElementById('plugin-grid');
      if (grid) grid.innerHTML = sorted.map(p => renderPluginCard(p)).join('');
    }
  });

  // 搜索框
  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase().trim();
      const filtered = plugins.filter(p => 
        !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.author.toLowerCase().includes(q)
      );
      const grid = document.getElementById('plugin-grid');
      if (grid) {
        if (filtered.length === 0) {
          grid.innerHTML = `<div class="col-span-full text-center py-16 text-gray-500">没找到匹配的插件 😢<br><span class="text-xs mt-2 block">试试换个关键词？</span></div>`;
        } else {
          grid.innerHTML = sortPlugins(filtered, window.__currentSort || 'stars').map(p => renderPluginCard(p)).join('');
        }
      }
    });
  }
}

// 给每个页面注入基础样式
const style = document.createElement('style');
style.textContent = `
  .line-clamp-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .scrollbar-hide::-webkit-scrollbar { display: none; }
  .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
`;
document.head.appendChild(style);

export { plugins, categories, ecosystemStats, formatNum, getCategoryName, getCategoryIcon, sortPlugins };
