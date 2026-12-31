// From the project root: npm run import:csdn -- catalog [startPage] | fetch <id|all> | summary | import <id>
// Review Markdown and images in .csdn-import/<id> before importing. Back up this ignored directory separately.
const fs = require('fs');
const path = require('path');
const https = require('https');
const { setTimeout: wait } = require('timers/promises');
const cheerio = require('cheerio');
const Turndown = require('turndown');
const { gfm } = require('turndown-plugin-gfm');

const owner = 'weixin_44465434';
const base = `https://blog.csdn.net/${owner}/article`;
const archive = '.csdn-import';
const manifest = path.join(archive, 'articles.json');
const report = path.join(archive, 'status.json');
const load = file => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const save = (file, value) => {
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2));
  fs.renameSync(file + '.tmp', file);
};
const articles = load(manifest);
const status = load(report);
const count = text => /^\d+$/.test(text) ? Number(text) : undefined;

async function download(url, image = false) {
  if (!image) {
    const file = path.join(archive, 'html', url.split('/').pop() + '.html');
    if (fs.existsSync(file)) return { data: fs.readFileSync(file) };
  }
  await wait(5000);
  return new Promise((resolve, reject) => {
    const req = https.get(url, response => {
      const type = response.headers['content-type'] || '';
      if (response.statusCode !== 200 || !(image ? /^image\/(png|jpe?g|gif|webp)\b/i : /text\/html/i).test(type)) {
        response.resume();
        return reject(new Error(`HTTP ${response.statusCode} ${type}`));
      }
      const chunks = [];
      let size = 0;
      response.on('error', reject);
      response.on('data', chunk => {
        size += chunk.length;
        if (size > 24 * 1024 * 1024) req.destroy(new Error('Oversized response'));
        else chunks.push(chunk);
      });
      response.on('end', () => resolve({ data: Buffer.concat(chunks), type }));
    });
    req.setTimeout(20000, () => req.destroy(new Error('Timeout')));
    req.on('error', reject);
  });
}

async function catalog() {
  let pages = 1;
  const start = Number(process.argv[3] || 1);
  if (!Number.isSafeInteger(start) || start < 1) throw new Error('Invalid start page');
  pages = start;
  for (let n = start; n <= pages; n++) {
    const { data } = await download(`${base}/list/${n}`);
    const html = data.toString();
    const $ = cheerio.load(html);
    const total = Number(html.match(/var listTotal\s*=\s*(\d+)/)?.[1]);
    const size = Number(html.match(/var pageSize\s*=\s*(\d+)/)?.[1]);
    if (!size || !total || !$('.article-item-box').length) throw new Error(`Invalid archive page ${n}`);
    pages = Math.ceil(total / size);
    $('.article-item-box').each((_, el) => {
      const box = $(el);
      const id = box.attr('data-articleid');
      const url = `${base}/details/${id}`;
      if (!/^\d+$/.test(id) || box.find('h4 a').attr('href')?.split('?')[0] !== url) return;
      const title = box.find('h4 a').clone().children().remove().end().text().trim();
      const date = box.find('.date').text().trim();
      const metric = name => count(box.find(`img[src*="${name}CountWhite"]`).parent().first().text().trim());
      if (!title || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(date)) return;
      articles[id] = { id, url, title, date, original: box.find('.article-type').text().trim() === '原创',
        views: metric('read'), comments: metric('comment'), captured: new Date().toISOString() };
    });
    save(manifest, articles);
    console.log(`Page ${n}/${pages}: ${Object.keys(articles).length}/${total}`);
  }
}

async function convert(item) {
  const { id, url, title, date } = item;
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(date)) throw new Error('Invalid date');
  if (!item.original || !/^\d+$/.test(id) || url !== `${base}/details/${id}`) throw new Error('Not a verified original');
  const folder = path.join(archive, id);
  const output = path.join(folder, `csdn-${id}.md`);
  if (fs.existsSync(output)) return;
  const html = (await download(url)).data.toString();
  const $ = cheerio.load(html);
  const body = $('#article_content #content_views');
  if (html.match(/var articleId\s*=\s*(\d+)/)?.[1] !== id || !/var articleType\s*=\s*1\s*;/.test(html) ||
      html.match(/var username\s*=\s*['"]([^'"]+)/)?.[1] !== owner || body.length !== 1 || !body.text().trim() ||
      $('#readmore-btn, .hide-article-box, .pay-box, .article-show-more, .blog-content-box .readall_box').length ||
      /付费后可阅读|登录后可阅读|关注博主即可阅读/.test(body.text())) throw new Error('Review ownership or completeness');
  const desc = $('meta[name="description"]').attr('content') || '';
  const stats = { ...item, likes: count(desc.match(/点赞(\d+)次/)?.[1]), favorites: count(desc.match(/收藏(\d+)次/)?.[1]) };
  body.find('script, style, .toc, .hljs-button, .copy-code-btn, .line-numbers-rows').remove();
  body.children('svg').filter((_, el) => $(el).children().not('defs,style,#raphael-marker-block').length === 0).remove();
  const formulas = [];
  body.find('.katex').each((_, el) => {
    const node = $(el);
    const source = node.find('.katex-mathml');
    const lines = source.text().trim().split(/\r?\n/);
    const tex = source.find('annotation[encoding="application/x-tex"]').text() ||
      (lines.length > 1 && lines.pop().trim());
    if (!tex) throw new Error('Missing formula source');
    const display = node.closest('.katex-display').length > 0;
    const math = require('katex').renderToString(tex, { output: 'mathml', displayMode: display, trust: false, strict: 'ignore' });
    node.replaceWith(`CSDNMATH${id}X${formulas.length}END`);
    formulas.push(math.replace(/\{/g, '&#123;').replace(/\}/g, '&#125;'));
  });
  if (body.find('iframe, video, audio, object, embed, svg, form, math').length) throw new Error('Embedded media or formulas need review');
  body.find('a').each((_, el) => {
    const href = $(el).attr('href');
    if (!href || href.startsWith('#')) return;
    const link = new URL(href, url);
    if (!['https:', 'http:', 'mailto:'].includes(link.protocol)) throw new Error('Unsupported link');
    $(el).attr('href', link.href);
  });
  const images = new Map();
  fs.mkdirSync(folder, { recursive: true });
  for (const el of body.find('img').toArray()) {
    const img = $(el);
    const src = new URL(img.attr('data-src') || img.attr('src'), url);
    if (!/^(?:img-blog[\w-]*|i-blog)\.csdnimg\.cn$/.test(src.hostname) || src.protocol !== 'https:' || src.port || src.username || src.password) throw new Error('External image needs review: ' + src.hostname);
    if (!images.has(src.href)) {
      const { data, type } = await download(src, true);
      const file = `${images.size + 1}.${type.split(';')[0].split('/')[1].replace('jpeg', 'jpg')}`;
      fs.writeFileSync(path.join(folder, file), data);
      images.set(src.href, `/images/blogs/csdn-${id}/${file}`);
    }
    img.attr('src', images.get(src.href));
  }
  const md = new Turndown({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
  md.use(gfm);
  md.addRule('codeBlock', {
    filter: 'pre',
    replacement: (_, node) => {
      const code = node.querySelector('code') || node;
      const lang = (code.className + ' ' + node.className).match(/(?:language-|lang-)([\w+-]+)/)?.[1] || 'text';
      const fence = '`'.repeat(Math.max(3, ...Array.from(code.textContent.matchAll(/`+/g), m => m[0].length + 1)));
      return `\n\n${fence}${lang}\n${code.textContent.trimEnd()}\n${fence}\n\n`;
    }
  });
  if (body.children('h1').first().text().trim() === title) body.children('h1').first().remove();
  const text = md.turndown(body.html()).replace(new RegExp(`CSDNMATH${id}X(\\d+)END`, 'g'), (_, i) => formulas[i]);
  const prose = text.replace(/^(`{3,})[^\n]*\n[\s\S]*?^\1$/gm, '');
  if (!text || text.includes('{%') || /<\/?(?:script|iframe|object|embed|style|form)\b/i.test(prose) ||
      (text.match(/<math\b/g) || []).length !== formulas.length) throw new Error('Manual Markdown review needed');
  const header = [`title: ${JSON.stringify(title)}`, `date: ${date}`, require('./csdn-taxonomy.cjs')($), `csdn: ${JSON.stringify(stats)}`];
  fs.writeFileSync(output, `---\n${header.join('\n')}\n---\n\n${text}\n`, { flag: 'wx' });
  console.log(id, text.length, 'chars,', images.size, 'images,', body.find('pre').length, 'code blocks');
}

async function main() {
  fs.mkdirSync(archive, { recursive: true });
  const [action, id] = process.argv.slice(2);
  if (action === 'catalog') return catalog();
  if (action === 'summary') {
    const items = Object.values(articles);
    console.log({ articles: items.length, views: items.reduce((sum, a) => sum + (a.views || 0), 0),
      saved: items.filter(a => status[a.id] === 'saved').length,
      imported: items.filter(a => fs.existsSync(path.join('source', '_posts', `csdn-${a.id}.md`))).length });
    return;
  }
  if (action === 'import') {
    if (!/^\d+$/.test(id) || status[id] !== 'saved') throw new Error('Review a saved article before importing');
    const folder = path.join(archive, id);
    const name = `csdn-${id}`;
    const target = path.join('source', '_posts', name + '.md');
    const images = path.join('source', 'images', 'blogs', name);
    if (fs.existsSync(target) || fs.existsSync(images)) throw new Error('Target already exists');
    for (const file of fs.readdirSync(folder).filter(f => /^\d+\.(png|jpg|webp|gif)$/.test(f))) {
      fs.mkdirSync(images, { recursive: true });
      fs.copyFileSync(path.join(folder, file), path.join(images, file), fs.constants.COPYFILE_EXCL);
    }
    fs.copyFileSync(path.join(folder, name + '.md'), target, fs.constants.COPYFILE_EXCL);
    return;
  }
  if (action !== 'fetch' || (id !== 'all' && !Object.hasOwn(articles, id))) throw new Error('Run catalog, then fetch <article ID|all>');
  const retryable = /^(HTTP |Timeout|Embedded media|Manual Markdown|.*ENOTFOUND)/;
  const queue = id === 'all' ? Object.values(articles).filter(a => a.original && (!status[a.id] || retryable.test(status[a.id]))) : [articles[id]];
  for (const item of queue) {
    try {
      try {
        await convert(item);
      } catch (err) {
        if (id !== 'all' || !err.message.startsWith('HTTP 521 ')) throw err;
        console.warn(item.id, 'HTTP 521; waiting one minute before a single retry');
        await wait(60000);
        await convert(item);
      }
      status[item.id] = 'saved';
    } catch (err) {
      status[item.id] = err.message;
      console.warn(item.id, err.message);
      if (id !== 'all' || /^HTTP (403|429|521)/.test(err.message)) throw err;
    } finally { save(report, status); }
  }
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
