// Builds the public site from site.json: profile, projects and contributions (main page) and the
// sections of items with a tip (games and apps page at /<builds.path>/, linked once from the main page).
// Files in site/ other than index.html (the template) are copied to the site root.
// Item with `repo` + `path`: cloned into src/<path> by the workflow (SOURCES_TOKEN for private repos),
// minified here and served at /<path>/. Its repo sends a `source-updated` dispatch on push.
// Item with `dir`: only that folder of the repo is served (for repos that build into a subfolder, such as site/).
// builds.unlisted: the games and apps page is still built, but not linked from the main page and kept out of search engines.
// Item with `url`: plain link card.
// Item with `unlisted: true`: still built and served at /<path>/, but left off the games and apps page.
// Local build: npm ci, git clone <repo> src/<path>, npm run build (output in dist/).
import { readFile, writeFile, mkdir, readdir, copyFile, rm } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { minify as minifyHtml } from 'html-minifier-terser';
import { minify as minifyJs } from 'terser';

const SRC = 'src';
const DIST = 'dist';
const BUILD_ID = (process.env.BUILD_ID || Date.now().toString(36)).slice(0, 8);

const htmlOptions = {
  collapseWhitespace: true,
  removeComments: true,
  minifyCSS: true,
  minifyJS: { compress: true, mangle: true },
};

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else out.push(full);
  }
  return out;
}

async function buildFile(from, to) {
  const ext = extname(from);
  if (!['.html', '.js', '.json'].includes(ext)) return copyFile(from, to);

  let code = await readFile(from, 'utf8');
  if (ext === '.html') {
    code = await minifyHtml(code, htmlOptions);
  } else if (ext === '.js') {
    // Give the service worker cache a per-build name so installed copies fetch the new files.
    if (from.endsWith('sw.js')) {
      code = code.replace(/const VERSION = '([^']+)'/, `const VERSION = '$1-${BUILD_ID}'`);
    }
    code = (await minifyJs(code, { compress: true, mangle: true })).code;
  } else {
    code = JSON.stringify(JSON.parse(code));
  }
  await writeFile(to, code);
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function buildItem(item) {
  const srcDir = join(SRC, item.path, item.dir || '');
  for (const file of await walk(srcDir)) {
    const rel = file.slice(srcDir.length + 1);
    if (rel === 'README.md' || rel === 'package.json' || rel.startsWith('node_modules') || rel.startsWith('test/')) continue;
    const to = join(DIST, item.path, rel);
    await mkdir(join(to, '..'), { recursive: true });
    await buildFile(file, to);
  }
}

const svg = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
  code: svg('<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>'),
  layers: svg('<path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>'),
  link: svg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
  chart: svg('<path d="M18 20V10M12 20V4M6 20v-6"/>'),
  shield: svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
  refresh: svg('<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'),
  check: svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/>'),
  server: svg('<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 6h.01M6 18h.01"/>'),
  spark: svg('<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/>'),
  award: svg('<circle cx="12" cy="8" r="6"/><path d="M8.21 13.89L7 22l5-3 5 3-1.21-8.12"/>'),
  window: svg('<rect x="3" y="3" width="8" height="8"/><rect x="13" y="3" width="8" height="8"/><rect x="3" y="13" width="8" height="8"/><rect x="13" y="13" width="8" height="8"/>'),
  doc: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>'),
};
const PACKAGE = svg('<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.3 7L12 12l8.7-5M12 22V12"/>');
const TERMINAL = svg('<path d="M4 17l6-6-6-6M12 19h8"/>');
const OUT = svg('<path d="M7 17L17 7M8 7h9v9"/>').replace('<svg', '<svg class="out"');
const TICK = svg('<path d="M20 6L9 17l-5-5"/>');
const INFO = svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>');
const PIN = svg('<path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>');

function heroHtml(profile) {
  const links = (profile.links || []).map(l =>
    `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener me">${escapeHtml(l.label)}</a>`).join('');
  return `
<header class="hero">
  ${profile.avatar ? `<img class="avatar" src="${escapeHtml(profile.avatar)}" alt="" width="128" height="128">` : ''}
  <div>
    <h1>${escapeHtml(profile.name)}</h1>
    ${profile.role ? `<p class="role">${escapeHtml(profile.role)}</p>` : ''}
    ${profile.location ? `<p class="meta">${PIN}${escapeHtml(profile.location)}</p>` : ''}
    ${links ? `<div class="links">${links}</div>` : ''}
  </div>
</header>`;
}

// Products worked on: icon, what it is, what the work covered.
function projectsHtml(p) {
  if (!p || !p.items?.length) return '';
  const cards = p.items.map(i => `
    <a class="project" href="${escapeHtml(i.url)}" target="_blank" rel="noopener">
      <span class="top">
        ${i.icon ? `<img src="${escapeHtml(i.icon)}" alt="" width="52" height="52">` : ''}
        <span class="text"><span class="name">${escapeHtml(i.name)}</span>${i.kind ? `<span class="kind">${escapeHtml(i.kind)}</span>` : ''}</span>
        ${OUT}
      </span>
      ${i.description ? `<span class="desc">${escapeHtml(i.description)}</span>` : ''}
      ${i.points?.length ? `<ul class="points">${i.points.map(x => `<li>${TICK}<span>${escapeHtml(x)}</span></li>`).join('')}</ul>` : ''}
      ${i.tags?.length ? `<ul class="chips">${i.tags.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>` : ''}
    </a>`).join('');
  return `<section id="projects"><h2>${escapeHtml(p.title)}</h2><div class="projects">${cards}</div></section>`;
}

// Grid of icon, title and one line; used for "What I do" and the certifications.
function canHtml(c, id) {
  if (!c || !c.items?.length) return '';
  const rows = c.items.map(i => `
    <div><span class="tile">${ICONS[i.icon] || ICONS.code}</span>
      <span class="text"><span class="name">${escapeHtml(i.name)}</span><span class="desc">${escapeHtml(i.description)}</span></span></div>`).join('');
  return `<section id="${id}"><h2>${escapeHtml(c.title)}</h2><div class="can">${rows}</div></section>`;
}

// Plugin type from the frankenstyle prefix; anything else is development tooling.
const TYPES = { local: 'Local plugin', block: 'Block', mod: 'Activity', filter: 'Filter', enrol: 'Enrolment', availability: 'Availability', tool: 'Admin tool' };

function contributionsHtml(c) {
  if (!c || !c.items?.length) return '';
  const rows = c.items.map(i => {
    const type = TYPES[i.name.split('_')[0]];
    const owner = (i.url.match(/github\.com\/([^/]+)\//) || [])[1];
    return `
    <a class="repo${type ? '' : ' tooling'}" href="${escapeHtml(i.url)}" target="_blank" rel="noopener">
      <span class="tile">${type ? PACKAGE : TERMINAL}</span>
      <span class="text">
        <span class="name">${escapeHtml(i.name)}</span>
        <span class="kind">${escapeHtml([type || 'Tooling', owner].filter(Boolean).join(' · '))}</span>
        ${i.description ? `<span class="desc">${escapeHtml(i.description)}</span>` : ''}
      </span>
      ${OUT}
    </a>`;
  }).join('');
  return `<section id="contributions"><h2>${escapeHtml(c.title)} <span class="count">${c.items.length}</span></h2>
    ${c.intro ? `<p class="intro">${escapeHtml(c.intro)}</p>` : ''}
    <div class="repos">${rows}</div></section>`;
}

// Main page: career overview. Games and apps only get one quiet link at the bottom.
function detailsHtml(site) {
  const profile = site.profile;
  const about = (profile.about || []).map(p => `<p>${escapeHtml(p)}</p>`).join('');
  const skills = (profile.skills || []).map(g => `
    <div class="skillset"><h3>${escapeHtml(g.group)}</h3><ul class="chips">${g.items.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ul></div>`).join('');
  const b = site.builds;
  return `
<main class="details">
  ${about ? `<section><h2>About</h2>${about}</section>` : ''}
  ${projectsHtml(site.projects)}
  ${canHtml(profile.can, 'work')}
  ${canHtml(profile.certifications, 'certifications')}
  ${skills ? `<section id="skills"><h2>Skills</h2><div class="skills">${skills}</div></section>` : ''}
  ${contributionsHtml(site.contributions)}
  ${b && !b.unlisted ? `<section><p class="more"><span>${escapeHtml(b.teaser)}</span><a href="${escapeHtml(b.path)}/">${escapeHtml(b.link)} →</a></p></section>` : ''}
</main>`;
}

// Games and apps page, one level below the site root. Repo-backed items link to their built path.
function itemCard(item) {
  const href = item.repo ? `../${item.path}/` : item.url;
  const icon = item.icon ? (item.repo ? `../${item.path}/${item.icon}` : item.icon) : null;
  const external = item.repo ? '' : ' target="_blank" rel="noopener"';
  return `
    <a class="item" href="${escapeHtml(href)}"${external}>
      ${icon ? `<img src="${escapeHtml(icon)}" alt="" width="44" height="44">` : ''}
      <span class="text">
        <span class="name">${escapeHtml(item.name)}</span>
        ${item.description ? `<span class="desc">${escapeHtml(item.description)}</span>` : ''}
      </span>
    </a>`;
}

function buildsHtml(site) {
  const groups = site.sections.map(section => {
    const items = section.items.filter(i => !i.unlisted);
    return items.length ? `
  <section class="group"><h2>${escapeHtml(section.title)} <span class="count">${items.length}</span></h2>
    <div class="list">${items.map(itemCard).join('')}</div></section>` : '';
  }).join('');
  return `
<a class="back" href="../">← ${escapeHtml(site.profile.name)}</a>
<header><h1>${escapeHtml(site.builds.title)}</h1>${site.builds.intro ? `<p class="lead">${escapeHtml(site.builds.intro)}</p>` : ''}</header>
<main>${groups}
  ${site.tip ? `<p class="tip">${INFO}<span>${escapeHtml(site.tip)}</span></p>` : ''}
</main>`;
}

async function buildIndex(site) {
  const profile = site.profile;
  // Everything in site/ except the template is a static asset (avatar, project icons).
  for (const entry of await readdir('site')) {
    if (entry !== 'index.html' && !entry.startsWith('.')) await copyFile(join('site', entry), join(DIST, entry));
  }
  const template = await readFile('site/index.html', 'utf8');
  const page = (title, description, avatar, pageClass, body) => minifyHtml(template
    .replaceAll('{{title}}', escapeHtml(title))
    .replaceAll('{{description}}', escapeHtml(description))
    .replaceAll('{{avatar}}', escapeHtml(avatar))
    .replace('{{pageClass}}', pageClass)
    .replace('<!--BODY-->', () => body), htmlOptions);
  const avatar = profile.avatar || '';
  await writeFile(join(DIST, 'index.html'), await page(site.title, [profile.role, profile.location].filter(Boolean).join(', '), avatar, '', heroHtml(profile) + detailsHtml(site)));
  if (site.builds) {
    await mkdir(join(DIST, site.builds.path), { recursive: true });
    await writeFile(join(DIST, site.builds.path, 'index.html'),
      (await page(`${site.builds.title} · ${site.title}`, site.builds.intro || '', avatar && `../${avatar}`, ' builds', buildsHtml(site))).replace('<head>', site.builds.unlisted ? '<head><meta name="robots" content="noindex">' : '<head>'));
  }
}

const site = JSON.parse(await readFile('site.json', 'utf8'));
const items = site.sections.flatMap(s => s.items);
await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });
for (const item of items.filter(i => i.repo)) {
  await buildItem(item);
  console.log(`built ${item.path}`);
}
await buildIndex(site);
console.log(`built index (${site.sections.length} sections, ${items.length} items, build ${BUILD_ID})`);
