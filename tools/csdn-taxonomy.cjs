const cheerio = require('cheerio');

function taxonomy($) {
  const categories = new Set();
  $('a.column-detail-name-link, .tags-box a[href*="category_"], a.article-column-name').each((_, el) => {
    const link = $(el);
    if (!link.attr('href')?.includes('/weixin_44465434/category_')) return;
    const name = link.text().trim();
    if (name) categories.add(name);
  });
  const keywords = $('meta[name="keywords"]').attr('content') || '';
  const labels = $('a[href*="from_tracking_code=tag_word"]').toArray().map(el => $(el).text().trim().replace(/^#/, ''));
  const tags = [...new Set((labels.length ? labels : keywords.split(/[,，]/)).map(x => x.trim()).filter(Boolean))];
  // Hexo interprets flat category arrays as parent/child, not parallel columns.
  return `categories: ${JSON.stringify([...categories].map(name => [name]))}\ntags: ${JSON.stringify(tags)}`;
}
module.exports = taxonomy;

if (require.main === module) {
  const fs = require('fs');
  const path = require('path');
  const { setTimeout: wait } = require('timers/promises');
  const dir = 'source/_posts';
  const cache = '.csdn-import/taxonomy';
  fs.mkdirSync(cache, { recursive: true });

  async function sync() {
    const files = fs.readdirSync(dir).filter(f => /^csdn-\d+\.md$/.test(f));
    let completed = 0;
    // Only replace the original importer placeholder, not manually edited labels.
    for (const file of files) {
      const id = file.match(/\d+/)[0];
      const saved = path.join(cache, id + '.json');
      const local = `.csdn-import/html/${id}.html`;
      let fields;
      if (fs.existsSync(saved)) {
        fields = JSON.parse(fs.readFileSync(saved, 'utf8'));
      } else {
        let html;
        if (fs.existsSync(local)) html = fs.readFileSync(local, 'utf8');
        else {
          await wait(5500);
          const url = `https://blog.csdn.net/weixin_44465434/article/details/${id}`;
          let res = await fetch(url, { signal: AbortSignal.timeout(20000) });
          if (res.status === 521) {
            await wait(60000);
            res = await fetch(url, { signal: AbortSignal.timeout(20000) });
          }
          if (res.status === 521) {
            console.warn(`${id}: skipped (521)`);
            continue;
          }
          if (!res.ok) throw new Error(`${id}: ${res.status}`);
          html = await res.text();
        }
        if (html.match(/var articleId\s*=\s*(\d+)/)?.[1] !== id || !/var username\s*=\s*['"]weixin_44465434['"]/.test(html)) throw new Error(`Unexpected article: ${id}`);
        fields = taxonomy(cheerio.load(html));
        fs.writeFileSync(saved, JSON.stringify(fields));
      }
      const target = path.join(dir, file);
      const text = fs.readFileSync(target, 'utf8');
      const updated = text.replace(/^(---\r?\ntitle: [^\n]+\ndate: [^\n]+\n)categories: \[CSDN\]\r?\n(?=csdn: )/, (_, prefix) => prefix + fields + '\n');
      if (updated !== text) fs.writeFileSync(target, updated);
      completed++;
      if (completed % 10 === 0) console.log(completed, '/', files.length);
    }
    console.log('Processed', completed);
  }
  sync().catch(err => { console.error(err.message); process.exitCode = 1; });
}
