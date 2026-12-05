'use strict';
// Data for the DEV mode: AI/tech news, GitHub & Hugging Face trends, new software. No API keys needed.
const { get, decode, stripTags, collect } = require('./sources');

// ---------------- News ----------------
const DEV_FEEDS = [
  { id: 'habr-ai', name: 'Хабр · ИИ', lang: 'ru', url: 'https://habr.com/ru/rss/hubs/artificial_intelligence/articles/?fl=ru' },
  { id: 'habr-news', name: 'Хабр · Новости', lang: 'ru', url: 'https://habr.com/ru/rss/news/?fl=ru' },
  { id: '3dnews', name: '3DNews', lang: 'ru', url: 'https://3dnews.ru/news/rss/' },
  { id: 'ixbt', name: 'iXBT', lang: 'ru', url: 'https://www.ixbt.com/export/news.rss' },
  { id: 'verge', name: 'The Verge AI', lang: 'en', url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml' },
  { id: 'techcrunch', name: 'TechCrunch AI', lang: 'en', url: 'https://techcrunch.com/category/artificial-intelligence/feed/' },
  { id: 'ars', name: 'Ars Technica', lang: 'en', url: 'https://feeds.arstechnica.com/arstechnica/technology-lab' },
  { id: 'simon', name: 'Simon Willison', lang: 'en', url: 'https://simonwillison.net/atom/everything/' },
  { id: 'hfblog', name: 'Hugging Face', lang: 'en', url: 'https://huggingface.co/blog/feed.xml' },
];
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

const hackerNews = {
  id: 'hn', name: 'Hacker News', lang: 'any',
  load: async () => {
    const j = await get('https://hn.algolia.com/api/v1/search?tags=front_page&numericFilters=points%3E80&hitsPerPage=30', 'json');
    return j.hits.map(x => ({
      title: x.title, link: x.url || `https://news.ycombinator.com/item?id=${x.objectID}`,
      date: Date.parse(x.created_at), desc: host(x.url), img: null, src: 'hn', srcName: 'Hacker News', lang: 'en',
      points: x.points, discuss: `https://news.ycombinator.com/item?id=${x.objectID}`,
    }));
  },
};
exports.devnews = () => collect(DEV_FEEDS, [hackerNews]);
exports.FEEDS = [...DEV_FEEDS, hackerNews];

// ---------------- Repositories ----------------
async function githubTrending(since = 'daily') {
  const html = await get(`https://github.com/trending?since=${since}`);
  return html.split('<article class="Box-row">').slice(1).map(a => {
    const path = a.match(/<h2[^>]*>\s*<a[^>]+href="\/([^"]+)"/)?.[1];
    if (!path) return null;
    const [owner, name] = path.split('/');
    const num = s => +(s || '0').replace(/[^\d]/g, '');
    return {
      owner, name, url: `https://github.com/${path}`,
      desc: stripTags(a.match(/<p class="col-9[^"]*">([\s\S]*?)<\/p>/)?.[1] || ''),
      lang: decode(a.match(/itemprop="programmingLanguage">([^<]+)</)?.[1] || ''),
      color: a.match(/repo-language-color"\s+style="background-color:\s*(#[0-9a-fA-F]{3,6})/)?.[1] || null,
      stars: num(a.match(new RegExp(`href="/${path}/stargazers"[^>]*>[\\s\\S]*?</svg>\\s*([\\d,]+)`))?.[1]),
      today: num(a.match(/([\d,]+)\s+stars? (?:today|this week)/)?.[1]),
    };
  }).filter(Boolean);
}

async function githubNew() {
  const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const j = await get(`https://api.github.com/search/repositories?q=created:%3E${since}&sort=stars&order=desc&per_page=25`, 'json');
  return (j.items || []).map(r => ({
    owner: r.owner.login, name: r.name, url: r.html_url, desc: r.description || '',
    lang: r.language || '', color: null, stars: r.stargazers_count, created: Date.parse(r.created_at),
  }));
}

async function hfModels() {
  const j = await get('https://huggingface.co/api/models?sort=trendingScore&limit=25', 'json');
  return j.map(m => ({
    id: m.id, url: `https://huggingface.co/${m.id}`, likes: m.likes, downloads: m.downloads,
    task: m.pipeline_tag || '', created: Date.parse(m.createdAt),
    size: (m.id.match(/(\d+(?:\.\d+)?)[Bb](?![a-z])/) || [])[1] ? `${m.id.match(/(\d+(?:\.\d+)?)[Bb](?![a-z])/)[1]}B` : '',
  }));
}

exports.repos = async () => {
  const [day, week, fresh, hf] = await Promise.allSettled([githubTrending('daily'), githubTrending('weekly'), githubNew(), hfModels()]);
  const val = r => r.status === 'fulfilled' ? r.value : [];
  if ([day, week, fresh, hf].every(r => r.status !== 'fulfilled')) throw new Error('err.repos');
  const seen = new Set();
  const trending = [...val(day).map(r => ({ ...r, period: 'day' })), ...val(week).map(r => ({ ...r, period: 'week' }))]
    .filter(r => !seen.has(r.url) && seen.add(r.url));
  return { trending, fresh: val(fresh), hf: val(hf) };
};

// ---------------- Software ----------------
exports.showhn = async () => {
  const since = Math.floor(Date.now() / 1000) - 10 * 86400;
  const j = await get(`https://hn.algolia.com/api/v1/search?tags=show_hn&numericFilters=points%3E40,created_at_i%3E${since}&hitsPerPage=40`, 'json');
  return j.hits.map(x => {
    const t = x.title.replace(/^Show HN:\s*/i, '');
    const m = t.match(/^(.{2,60}?)\s+[–—-]\s+(.+)$/) || t.match(/^(.{2,40}?):\s+(.+)$/);
    return {
      name: m ? m[1] : t, pitch: m ? m[2] : '', url: x.url || `https://news.ycombinator.com/item?id=${x.objectID}`,
      discuss: `https://news.ycombinator.com/item?id=${x.objectID}`, points: x.points, comments: x.num_comments,
      date: Date.parse(x.created_at), host: host(x.url),
    };
  }).sort((a, b) => b.points - a.points);
};

// Notable tools to follow; each costs one GitHub API call per refresh (refreshed every 6 h)
const TOOLS = [
  ['anthropics/claude-code', 'Claude Code'], ['ollama/ollama', 'Ollama'], ['ggml-org/llama.cpp', 'llama.cpp'],
  ['astral-sh/uv', 'uv'], ['zed-industries/zed', 'Zed'], ['microsoft/PowerToys', 'PowerToys'],
  ['microsoft/vscode', 'VS Code'], ['comfyanonymous/ComfyUI', 'ComfyUI'], ['open-webui/open-webui', 'Open WebUI'],
  ['obsidianmd/obsidian-releases', 'Obsidian'], ['electron/electron', 'Electron'], ['nodejs/node', 'Node.js'],
];
exports.releases = async () => {
  const res = await Promise.allSettled(TOOLS.map(async ([repo, name]) => {
    const r = await get(`https://api.github.com/repos/${repo}/releases/latest`, 'json');
    return { name, repo, tag: r.tag_name, title: r.name, url: r.html_url, date: Date.parse(r.published_at) };
  }));
  const list = res.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!list.length) throw new Error('err.github');
  return list.sort((a, b) => b.date - a.date);
};
