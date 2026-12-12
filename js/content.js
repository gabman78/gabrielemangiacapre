// Renders publications (Google Scholar + OpenAlex snapshot) and projects
// (curated list + live GitHub API, with a snapshot fallback).
const GH_USER = 'gabman78';

const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function json(url, ms = 6000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function ago(iso) {
  const s = (new Date(iso) - Date.now()) / 1000;
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [u, sec] of units) if (Math.abs(s) >= sec) return rtf.format(Math.round(s / sec), u);
  return 'just now';
}
const fmtDate = (iso) => new Date(iso).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' });

const LANG_COLORS = { Python: '#3572A5', JavaScript: '#f1e05a', HTML: '#e34c26', Java: '#b07219', CSS: '#663399', TypeScript: '#3178c6' };

/* ---------------- Publications ---------------- */
const TYPE_LABEL = { conference: 'Conference', journal: 'Journal', preprint: 'Preprint' };

function citation(p) {
  const authors = p.authors.map((a) => a.name).join(', ');
  return `${authors}. "${p.title}." ${p.venue.replace(/,\s*\d{4}$/, '')}${p.year ? `, ${p.year}` : ''}.${p.links?.doi ? ' ' + p.links.doi : ''}`;
}

function pubCard(p, i) {
  const L = { ...(p.links || {}) };
  if (L.arxiv && /arxiv/i.test(L.doi || '')) delete L.doi; // arXiv DOI duplicates the arXiv link
  const primary = L.doi || L.arxiv || L.scholar;
  const first = p.authors[0]?.me;
  const venue = p.venue_short ? `${p.venue_short}${p.year && p.venue_short !== 'arXiv' ? ' ' + p.year : ''}` : p.year;
  const btn = (href, label, cls = '') => (href ? `<a class="btn ${cls}" href="${esc(href)}" target="_blank" rel="noopener">${label}<span>↗</span></a>` : '');
  return `
  <article class="pub-card${i === 0 ? ' featured' : ''}" data-type="${esc(p.type)}" data-reveal data-tilt>
    <div class="pub-top">
      <span class="venue-badge">${esc(venue)}</span>
      <span class="mono pub-type">${TYPE_LABEL[p.type] || ''}</span>
      ${first ? '<span class="mono first-author">First author</span>' : ''}
      <span class="mono cites" title="Citations on Google Scholar">${p.citations ? `★ ${p.citations} citation${p.citations > 1 ? 's' : ''}` : 'New'}</span>
    </div>
    <h3 class="pub-title"><a href="${esc(primary)}" target="_blank" rel="noopener">${esc(p.title)}</a></h3>
    <p class="pub-authors">${p.authors.map((a) => (a.me ? `<strong>${esc(a.name)}</strong>` : esc(a.name))).join(', ')}</p>
    <p class="pub-venue">${esc(p.venue)}</p>
    ${p.topics?.length ? `<ul class="pub-topics">${p.topics.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    <div class="pub-links">
      ${btn(L.doi, 'Paper', 'primary')}${btn(L.arxiv, 'arXiv', L.doi ? '' : 'primary')}${btn(L.pdf, 'PDF')}${btn(L.scholar, 'Scholar')}
      <button class="btn ghost" type="button" data-cite="${esc(citation(p))}">Cite</button>
    </div>
  </article>`;
}

async function renderPublications() {
  const grid = document.getElementById('pub-grid');
  let data;
  try {
    data = await json('data/publications.json');
  } catch {
    return null;
  }
  const items = data.items || [];
  grid.innerHTML = items.map(pubCard).join('');

  // filters
  const counts = items.reduce((m, p) => ((m[p.type] = (m[p.type] || 0) + 1), m), {});
  const filters = document.getElementById('pub-filters');
  const types = Object.keys(TYPE_LABEL).filter((t) => counts[t]);
  filters.innerHTML =
    `<button class="filter active" data-filter="all">All <span>${items.length}</span></button>` +
    types.map((t) => `<button class="filter" data-filter="${t}">${TYPE_LABEL[t]} <span>${counts[t]}</span></button>`).join('');
  filters.addEventListener('click', (e) => {
    const b = e.target.closest('.filter');
    if (!b) return;
    filters.querySelectorAll('.filter').forEach((x) => x.classList.toggle('active', x === b));
    const f = b.dataset.filter;
    grid.querySelectorAll('.pub-card').forEach((c) => c.classList.toggle('filtered-out', f !== 'all' && c.dataset.type !== f));
  });

  // cite → clipboard
  grid.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cite]');
    if (!b) return;
    try {
      await navigator.clipboard.writeText(b.dataset.cite);
      b.textContent = 'Copied ✓';
    } catch {
      b.textContent = 'Copy failed';
    }
    setTimeout(() => (b.textContent = 'Cite'), 1800);
  });

  // metrics
  const m = data.profile?.metrics || {};
  document.getElementById('scholar-metrics').innerHTML = [
    ['Citations', m.citations],
    ['h-index', m.h_index],
    ['Papers', items.length],
  ]
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `<div><span class="metric-num">${v}</span><span class="mono">${k}</span></div>`)
    .join('');
  const sync = document.getElementById('scholar-sync');
  if (data.profile?.url) sync.href = data.profile.url;
  if (data.updated) sync.querySelector('span').textContent = `Synced from Google Scholar · ${fmtDate(data.updated)}`;

  return { publications: items.length, citations: m.citations ?? items.reduce((s, p) => s + (p.citations || 0), 0) };
}

/* ---------------- Projects ---------------- */
async function loadRepos() {
  try {
    const live = await json(`https://api.github.com/users/${GH_USER}/repos?per_page=100&sort=pushed`, 5000);
    return { live: true, repos: live.filter((r) => !r.fork) };
  } catch {
    try {
      const snap = await json('data/github.json');
      return { live: false, repos: snap.repos || [] };
    } catch {
      return { live: false, repos: [] };
    }
  }
}

function ghStats(r) {
  if (!r) return '';
  const lang = r.language ? `<span><i class="lang-dot" style="background:${LANG_COLORS[r.language] || '#8b93a8'}"></i>${esc(r.language)}</span>` : '';
  return `<div class="gh-stats mono">
    ${r.stargazers_count ? `<span title="Stars">★ ${r.stargazers_count}</span>` : ''}
    ${r.forks_count ? `<span title="Forks">⑂ ${r.forks_count}</span>` : ''}
    ${lang}
    <span>Updated ${ago(r.pushed_at)}</span>
  </div>`;
}

function projectCard(p, i, byName) {
  const repo = p.repo ? byName[p.repo.toLowerCase()] : null;
  const links = [...(p.links || [])];
  if (repo) links.push({ label: 'Code', url: repo.html_url });
  return `
  <article class="proj-card${i === 0 ? ' big' : ''}" style="--h:${p.hue ?? 190}" data-reveal data-tilt>
    <div class="proj-cover" aria-hidden="true">
      <span class="proj-glyph">${esc(p.glyph || '◆')}</span>
      <span class="mono proj-year">${esc(p.year)}</span>
    </div>
    <div class="proj-body">
      <span class="mono proj-kind">${esc(p.kind)}</span>
      <h3>${esc(p.title)}</h3>
      <p>${esc(p.summary)}</p>
      ${p.highlights?.length ? `<ul class="proj-highlights">${p.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
      ${p.stack?.length ? `<p class="mono proj-stack">${p.stack.map(esc).join(' · ')}</p>` : ''}
      ${ghStats(repo)}
      ${links.length ? `<div class="pub-links">${links.map((l, k) => `<a class="btn ${k === 0 ? 'primary' : ''}" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}<span>↗</span></a>`).join('')}</div>` : '<p class="mono private-note">Private client project</p>'}
    </div>
  </article>`;
}

function repoCard(r) {
  const name = r.name.replace(/[_-]+/g, ' ');
  return `
  <a class="repo-card" href="${esc(r.html_url)}" target="_blank" rel="noopener" data-reveal>
    <span class="mono repo-owner">${GH_USER} /</span>
    <h3>${esc(name)}</h3>
    <p>${esc(r.description || 'Source code on GitHub.')}</p>
    ${ghStats(r)}
  </a>`;
}

async function renderProjects() {
  let curated = { featured: [], hide_repos: [] };
  try {
    curated = await json('data/projects.json');
  } catch {}
  const { live, repos } = await loadRepos();
  const byName = Object.fromEntries(repos.map((r) => [r.name.toLowerCase(), r]));

  document.getElementById('project-grid').innerHTML = curated.featured.map((p, i) => projectCard(p, i, byName)).join('');

  const used = new Set([...curated.featured.map((p) => (p.repo || '').toLowerCase()), ...(curated.hide_repos || []).map((n) => n.toLowerCase())]);
  const rest = repos.filter((r) => !used.has(r.name.toLowerCase()) && !r.archived);
  if (rest.length) {
    document.getElementById('repo-grid').innerHTML = rest.map(repoCard).join('');
    document.getElementById('more-repos').hidden = false;
  }
  if (!live) document.querySelectorAll('#projects .sync-note span').forEach((s) => (s.textContent = `GitHub · @${GH_USER}`));
  return { repos: repos.filter((r) => !(curated.hide_repos || []).includes(r.name)).length };
}

export async function renderContent() {
  const [pubs, proj] = await Promise.all([renderPublications().catch(() => null), renderProjects().catch(() => null)]);
  const stats = { ...(pubs || {}), ...(proj || {}) };
  document.querySelectorAll('[data-stat]').forEach((el) => {
    const v = stats[el.dataset.stat];
    if (v !== undefined) el.dataset.count = String(v);
  });
}
