// Cross-check article metadata against the public column indexes (Node 22).
const fs = require('node:fs');
const cheerio = require('cheerio');
const { setTimeout: wait } = require('node:timers/promises');
const base = 'https://blog.csdn.net/weixin_44465434';
const dir = '.csdn-import/html';
async function read(url, file) {
  if (!fs.existsSync(file)) {
    await wait(6000);
    let res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (res.status === 521) {
      await wait(60000);
      res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    }
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const html = await res.text();
    if (!html.includes('column_article_list') && !html.includes('special-column-name')) throw new Error(`Invalid list: ${url}`);
    fs.writeFileSync(file, html);
  }
  return cheerio.load(fs.readFileSync(file));
}
async function main() {
  fs.mkdirSync(dir, { recursive: true });
  const index = await read(`${base}/list/2`, `${dir}/2.html`);
  const links = index('.special-column-name').toArray();
  if (!links.length) throw new Error('No columns');
  const membership = new Map();
  for (const link of links) {
    const name = index(link).text().trim();
    const column = link.attribs.href.match(/category_(\d+)\.html/)?.[1];
    if (!column || !name) continue;
    let pages = 1;
    for (let n = 1; n <= pages; n++) {
      const key = column + (n > 1 ? `_${n}` : '');
      const $ = await read(`${base}/category_${key}.html`, `${dir}/column-${key}.html`);
      const html = $.html();
      const size = Number(html.match(/var pageSize\s*=\s*(\d+)/)?.[1]);
      const total = Number(html.match(/var listTotal\s*=\s*(\d+)/)?.[1]);
      if (size && total) pages = Math.ceil(total / size);
      $('.column_article_list a[href]').each((_, el) => {
        const href = el.attribs.href;
        if (!href.startsWith(`${base}/article/details/`)) return;
        const id = href.split('/').pop().split('?')[0];
        if (!membership.has(id)) membership.set(id, new Set());
        membership.get(id).add(name);
      });
    }
  }
  let changed = 0;
  for (const [id, columns] of membership) {
    if (!/^\d+$/.test(id)) continue;
    const target = `source/_posts/csdn-${id}.md`;
    if (!fs.existsSync(target)) continue;
    const text = fs.readFileSync(target, 'utf8');
    const updated = text.replace(/^categories: (\[.*\])\r?$/m, (line, value) => {
      if (value === '[CSDN]') return line;
      const names = new Set([...JSON.parse(value).flat(), ...columns]);
      return 'categories: ' + JSON.stringify([...names].map(name => [name]));
    });
    if (updated !== text) { fs.writeFileSync(target, updated); changed++; }
  }
  console.log('Checked', links.length, 'columns; supplemented', changed, 'posts');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
