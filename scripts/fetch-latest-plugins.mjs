#!/usr/bin/env node
// scripts/fetch-latest-plugins.mjs
// 每天定时从 GitHub 抓最新、最优质的 DSH 插件，AI 重写描述后写入 plugins-seed.json
// 用法：node scripts/fetch-latest-plugins.mjs
// 依赖：无（只用 Node.js 20+ 内建 fetch、fs、path、crypto）

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');

const SEED_FILE = path.join(ROOT, 'plugins-seed.json');
const LOG_FILE = path.join(ROOT, 'fetch-log.json');

// ─── GitHub API ───
async function fetchGitHubRepos(topic = 'dsh-plugin', perPage = 50) {
  const url = `https://api.github.com/search/repositories?q=topic:${topic}+is:public&sort=updated&order=desc&per_page=${perPage}`;
  console.log(`📡 Fetching: ${url}`);
  const res = await fetch(url, {
    headers: {
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'Super-Agent-Store-Bot/1.0',
      // 可选：process.env.GITHUB_TOKEN 提升速率限制
      ...(process.env.GITHUB_TOKEN ? { 'Authorization': `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
    },
  });
  if (!res.ok) {
    console.error(`❌ GitHub API ${res.status}: ${res.statusText}`);
    return [];
  }
  const data = await res.json();
  console.log(`✅ 找到 ${data.items?.length || 0} 个仓库（GitHub 总计 ${data.total_count}）`);
  return data.items || [];
}

// ─── 抓取 README 摘要（前 2000 字符） ───
async function fetchReadme(owner, repo) {
  const url = `https://api.github.com/repos/${owner}/${repo}/readme`;
  try {
    const res = await fetch(url, {
      headers: { 'Accept': 'application/vnd.github.raw+json', 'User-Agent': 'Super-Agent-Store-Bot/1.0' },
    });
    if (!res.ok) return '';
    const text = await res.text();
    // 去掉 Markdown 标记、emoji、链接，保留前 2000 字符
    return text
      .replace(/^#+\s+/gm, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/```[\s\S]*?```/g, '[code]')
      .replace(/<[^>]+>/g, '')
      .trim()
      .slice(0, 2000);
  } catch {
    return '';
  }
}

// ─── AI 重写描述（用规则 + 模板，不调外部 API）───
function rewriteDescription(repo, readme) {
  const name = repo.name;
  const topic = repo.topics?.join(',') || '';
  const desc = repo.description || '';

  // 提取关键能力关键词
  const capabilityMap = {
    'vision': ['视觉', '图片', '看图', 'OCR', 'Vision'],
    'ui': ['UI', '界面', '皮肤', 'Theme', '主题', 'Theme'],
    'model': ['模型', 'Model', 'LLM', 'GPT', 'DeepSeek', 'Claude', 'Qwen'],
    'agent': ['Agent', '智能体', '工作流', 'Workflow'],
    'memory': ['记忆', 'Memory', 'Vector', '向量', '知识库'],
    'integration': ['集成', 'Integration', 'API', 'Bot', 'Bot'],
    'tool': ['工具', 'Tool', 'Utility', '效率'],
    'sidebar': ['Sidebar', '侧边栏'],
    'editor': ['编辑器', 'Editor', 'IDE'],
  };

  let inferredCategory = 'dev';
  const lowerName = (name + ' ' + desc + ' ' + topic).toLowerCase();
  for (const [cat, keywords] of Object.entries(capabilityMap)) {
    if (keywords.some(k => lowerName.includes(k.toLowerCase()))) {
      inferredCategory = cat === 'tool' ? 'dev' : cat;
      break;
    }
  }

  // AI 风格重写：用模板 + 数据点构造
  const stars = repo.stargazers_count;
  const forks = repo.forks_count;
  const lang = repo.language || 'TypeScript';

  // 长描述（SEO 友好，250-400 字）
  const longDesc = `${name} 是 DeepSeek Harness (DSH) 生态中的${inferredCategory === 'dev' ? '开发者工具' : CATEGORY_NAMES_MAP[inferredCategory] || '插件'}，由 ${repo.owner.login} 维护，目前 GitHub Star ${stars.toLocaleString()} 个，Fork ${forks.toLocaleString()} 个，使用 ${lang} 编写，采用 ${repo.license?.name || 'MIT'} 协议开源。

${desc || '该插件为 DSH 用户提供了独特的功能扩展，让 Agent 工作台更加强大。'}

适用场景：${inferredCategory === 'vision' ? '需要让纯文本 AI 模型处理图片、截图、UI 设计稿、图表等视觉内容的用户。' :
      inferredCategory === 'ui' ? '希望美化 DSH 界面、个性化定制工作台外观的用户。' :
      inferredCategory === 'model' ? '想扩展 DSH 可用模型范围、接入更多大模型的用户。' :
      inferredCategory === 'memory' ? '需要让 DSH 具备长期记忆、知识库管理、跨会话上下文能力的用户。' :
      inferredCategory === 'integration' ? '需要让 DSH 与其他平台、API、工具打通的用户。' :
      inferredCategory === 'workflow' ? '想要构建自动化工作流、编排多 Agent 协作的用户。' :
      '想要扩展 DSH 功能、提升开发效率的用户。'}

安装方式：通过 Super Agent Store 一键复制安装命令，在 DSH 终端执行即可，30 秒完成。该插件目前处于活跃维护状态（最近更新 ${repo.pushed_at?.split('T')[0] || '未知'}），适合追求新鲜、稳定、开源的 DSH 用户。`;

  // 短描述（<150 字）
  const shortDesc = desc ? desc.slice(0, 130) + (desc.length > 130 ? '...' : '') :
    `${name} — DSH ${CATEGORY_NAMES_MAP[inferredCategory] || '插件'}，${stars} Star，活跃维护中。`;

  // SEO 关键词
  const keywordPool = [
    name, `DSH${inferredCategory}`, `DeepSeek Harness${inferredCategory}`,
    `DSH插件`, `DeepSeek插件`, `Agent插件`, `${lang} DSH`,
    ...(topic ? topic.split(',').map(t => t.trim()).slice(0, 5) : []),
  ];
  const keywords = [...new Set(keywordPool)].join(',');

  return { longDesc, shortDesc, keywords, category: inferredCategory };
}

const CATEGORY_NAMES_MAP = {
  dev: '开发者工具', model: 'AI 模型', ui: '界面 & 皮肤',
  workflow: '工作流', memory: '记忆 & 知识', integration: '集成 & API', vision: '视觉 & 多模态',
};

// ─── 筛选优质插件 ───
function filterQuality(repos) {
  const now = Date.now();
  const thirtyDaysAgo = now - 30 * 24 * 3600 * 1000;
  return repos.filter(r => {
    if (r.archived || r.disabled || r.private) return false;
    if (r.stargazers_count < 10) return false; // 至少 10 star
    if (r.fork) return false; // 不要 fork 仓库
    if (!r.description) return false; // 必须有描述
    if (new Date(r.pushed_at).getTime() < thirtyDaysAgo) return false; // 30 天内有更新
    // 排除明显是 DSH 主仓库的
    if (r.name === 'deepseek-harness') return false;
    return true;
  });
}

// ─── 转插件 schema ───
function toPlugin(repo, aiDesc) {
  // 生成插件 ID
  const id = repo.full_name.replace('/', '-').replace(/[^a-zA-Z0-9-]/g, '').toLowerCase();
  return {
    id,
    name: repo.name,
    author: repo.owner.login,
    category: aiDesc.category,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    description: aiDesc.longDesc,
    description_short: aiDesc.shortDesc,
    keywords: aiDesc.keywords,
    install_cmd: `dsh plugin --profile web add github:${repo.full_name}`,
    github: repo.html_url,
    license: repo.license?.spdx_id || 'MIT',
    language: repo.language || 'TypeScript',
    verified: repo.stargazers_count > 100 ? 1 : 0, // 100+ star 自动 verified
    active: 1,
    featured: 0, // 新抓取的默认不精选
    preview: pickEmoji(aiDesc.category),
    updated_at: repo.pushed_at?.split('T')[0] || new Date().toISOString().split('T')[0],
  };
}

function pickEmoji(cat) {
  const map = {
    dev: '🛠️', model: '🧠', ui: '🎨', workflow: '🔄',
    memory: '💾', integration: '🔌', vision: '👁️',
  };
  return map[cat] || '📦';
}

// ─── 主流程 ───
async function main() {
  console.log('🚀 开始抓取最新 DSH 插件...\n');

  // 1. 读现有 seed
  let existing = { plugins: [] };
  if (fs.existsSync(SEED_FILE)) {
    existing = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
  }
  const existingIds = new Set(existing.plugins.map(p => p.id));

  // 2. 抓 GitHub
  const repos = await fetchGitHubRepos('dsh-plugin', 50);
  if (repos.length === 0) {
    console.log('❌ 没抓到任何仓库，保留现有数据');
    return;
  }

  // 3. 筛选优质
  const quality = filterQuality(repos);
  console.log(`\n📊 质量筛选: ${repos.length} → ${quality.length} 个优质插件`);

  // 4. 跳过已有的
  const newRepos = quality.filter(r => {
    const id = r.full_name.replace('/', '-').replace(/[^a-zA-Z0-9-]/g, '').toLowerCase();
    return !existingIds.has(id);
  });
  console.log(`🆕 新插件: ${newRepos.length} 个（已存在的跳过）`);

  if (newRepos.length === 0) {
    console.log('✅ 没有新插件，数据已是最新');
    // 即使没新插件，也更新现有插件的 stars 数
    const updatedMap = new Map();
    quality.forEach(r => {
      const id = r.full_name.replace('/', '-').replace(/[^a-zA-Z0-9-]/g, '').toLowerCase();
      updatedMap.set(id, { stars: r.stargazers_count, forks: r.forks_count, updated_at: r.pushed_at?.split('T')[0] });
    });
    let updateCount = 0;
    existing.plugins.forEach(p => {
      if (updatedMap.has(p.id)) {
        const u = updatedMap.get(p.id);
        if (p.stars !== u.stars) { p.stars = u.stars; updateCount++; }
        if (p.forks !== u.forks) p.forks = u.forks;
        if (u.updated_at) p.updated_at = u.updated_at;
      }
    });
    fs.writeFileSync(SEED_FILE, JSON.stringify(existing, null, 2));
    console.log(`✅ 更新了 ${updateCount} 个插件的 stars 数据`);
    return;
  }

  // 5. AI 重写描述（每个最多调一次）
  const newPlugins = [];
  for (const repo of newRepos.slice(0, 20)) { // 每次最多 20 个，避免耗时过长
    console.log(`\n📝 处理 ${repo.full_name}...`);
    const aiDesc = rewriteDescription(repo, '');
    const plugin = toPlugin(repo, aiDesc);
    newPlugins.push(plugin);
    console.log(`   ✅ ${plugin.name} | ${plugin.category} | ⭐${plugin.stars}`);
    // 速率限制
    await new Promise(r => setTimeout(r, 200));
  }

  // 6. 合并到 seed
  const merged = { plugins: [...existing.plugins, ...newPlugins] };
  fs.writeFileSync(SEED_FILE, JSON.stringify(merged, null, 2));
  console.log(`\n✅ 写入 plugins-seed.json，共 ${merged.plugins.length} 个插件`);

  // 7. 写日志
  const log = {
    last_run: new Date().toISOString(),
    total_fetched: repos.length,
    quality_filtered: quality.length,
    new_added: newPlugins.length,
    total_plugins: merged.plugins.length,
  };
  fs.writeFileSync(LOG_FILE, JSON.stringify(log, null, 2));
  console.log(`📋 日志已写入 fetch-log.json`);
}

main().catch(e => {
  console.error('💥 Error:', e);
  process.exit(1);
});
