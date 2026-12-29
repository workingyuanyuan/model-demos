// 把 demos/ 底下每件作品建置好，連同首頁放進 _site/，並更新 README.md 的目錄表。
// node build.mjs           全部建置
// node build.mjs --index   只重做首頁和目錄表（不建置作品）
// node build.mjs --index --check   目錄表和 demo.json 不一致就失敗
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('./', import.meta.url)), at = (...p) => join(root, ...p);
const REPO = 'https://github.com/workingyuanyuan/model-demos', SITE = 'https://yuanaruru.com/model-demos';
const onlyIndex = process.argv.includes('--index'), check = process.argv.includes('--check');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

const demos = readdirSync(at('demos'), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => {
  const file = at('demos', e.name, 'demo.json');
  if (!existsSync(file)) { console.error(`demos/${e.name} 沒有 demo.json`); process.exit(1); }
  return { ...JSON.parse(readFileSync(file, 'utf8')), slug: e.name };
}).sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.slug.localeCompare(b.slug));

const bad = [];
for (const d of demos) {
  const no = m => bad.push(`${d.slug}：${m}`);
  for (const k of ['title', 'summary', 'alt']) if (!d[k]) no(`缺 ${k}`);
  if (!existsSync(at('demos', d.slug, 'cover.jpg'))) no('缺封面 cover.jpg');
  if (d.colors?.length !== 3 || d.colors.some(c => !/^#[0-9a-f]{6}$/i.test(c))) no('colors 要有三個 #rrggbb：底色、文字、按鈕');
  if (!d.output?.length) no('缺 output，要寫建置好的資料夾，或要公開的檔案清單');
  if (!d.runs?.length) no('runs 至少要有一筆');
  for (const r of d.runs ?? []) if (r.date && !/^\d{4}-\d\d-\d\d$/.test(r.date)) no('date 要寫成 2026-12-29');
  if (d.runs?.length > 1 && d.runs.some(r => !r.path)) no('有多個模型時，每筆 runs 都要有 path，指到那個模型做的版本');
}
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }

const link = (d, r) => `${d.slug}/${r.path ?? ''}`;
const model = r => esc(r.model ?? '模型未知');
const facts = (d, r) => [
  r.date && `<div><dt>首次提交</dt><dd>${esc(r.date)}</dd></div>`,
  `<div><dt>推理強度</dt><dd>${esc(r.effort ?? '未知')}</dd></div>`,
  !d.prompt && '<div><dt>提示詞</dt><dd>未知</dd></div>',
].filter(Boolean).join('');
// 只有一個模型做過：模型名放大。同一題給多個模型：每個模型一列，各自能打開。
const runs = d => d.runs.length === 1
  ? `<p class="model">${model(d.runs[0])}</p>
      <dl>${facts(d, d.runs[0])}</dl>`
  : `<ul class="runs">${d.runs.map(r => `<li><a href="${esc(link(d, r))}"><b>${model(r)}</b><span>${esc([r.effort && `推理 ${r.effort}`, r.date].filter(Boolean).join('，'))}</span></a></li>`).join('')}</ul>`;
const card = (d, i) => `
  <article id="${esc(d.slug)}" style="--bg:${d.colors[0]};--ink:${d.colors[1]};--hit:${d.colors[2]}">
    <a class="shot" href="${esc(link(d, d.runs[0]))}" tabindex="-1"><img src="covers/${esc(d.slug)}.jpg" alt="${esc(d.alt)}"${i > 2 ? ' loading="lazy"' : ''}></a>
    <div class="text">
      <h2>${esc(d.title)}</h2>
      <p class="sum">${esc(d.summary)}</p>
      ${runs(d)}
      ${d.tests?.length ? `<p class="tests">${d.tests.map(t => `<span>${esc(t)}</span>`).join('')}</p>` : ''}
      ${d.prompt ? `<details><summary>看提示詞</summary><pre>${esc(d.prompt)}</pre></details>` : ''}
      <p class="go">${d.runs.length === 1 ? `<a class="open" href="${esc(link(d, d.runs[0]))}" aria-label="打開 ${esc(d.title)}">打開 demo</a>` : ''}<a href="${REPO}/tree/main/demos/${esc(d.slug)}">原始碼</a></p>
      ${d.tip ? `<p class="tip">${esc(d.tip)}</p>` : ''}
    </div>
  </article>`;

const cell = s => String(s).replace(/\|/g, '\\|');
const table = ['| Demo | 模型 | 首次提交 | 程式碼 |', '|---|---|---|---|',
  ...demos.flatMap(d => d.runs.map(r => `| [${cell(d.title)}](${SITE}/${link(d, r)}) | ${cell(r.model ?? '未知')} | ${r.date ?? '未知'} | [demos/${d.slug}](demos/${d.slug}/) |`))].join('\n');
const old = readFileSync(at('README.md'), 'utf8');
const readme = old.replace(/(<!-- DEMOS:START -->)[\s\S]*(<!-- DEMOS:END -->)/, (_, a, b) => `${a}\n${table}\n${b}`);
if (check && readme !== old) { console.error('README.md 的目錄表過期了，請執行 node build.mjs --index'); process.exit(1); }
writeFileSync(at('README.md'), readme);

rmSync(at('_site'), { recursive: true, force: true });
mkdirSync(at('_site/covers'), { recursive: true });
writeFileSync(at('_site/index.html'), readFileSync(at('site/template.html'), 'utf8').replace('<!--DEMOS-->', () => demos.map(card).join('\n')));
// 首頁和每件作品各一行。
writeFileSync(at('_site/sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', ...demos.flatMap(d => d.runs.map(r => link(d, r)))].map(p => `  <url><loc>${esc(`${SITE}/${p}`)}</loc></url>`).join('\n')}
</urlset>
`);
for (const d of demos) cpSync(at('demos', d.slug, 'cover.jpg'), at('_site/covers', `${d.slug}.jpg`));

if (!onlyIndex) for (const d of demos) {
  const dir = at('demos', d.slug);
  for (const cmd of d.build ?? []) { console.log(`\n[${d.slug}] ${cmd}`); execSync(cmd, { cwd: dir, stdio: 'inherit' }); }
  if (Array.isArray(d.output)) for (const f of d.output) cpSync(join(dir, f), at('_site', d.slug, f), { recursive: true });
  else cpSync(join(dir, d.output), at('_site', d.slug), { recursive: true });
  for (const r of d.runs) if (!existsSync(at('_site', link(d, r), 'index.html'))) { console.error(`${link(d, r)} 沒有 index.html`); process.exit(1); }
}
console.log(`\n${demos.length} 件作品，輸出在 _site/`);
