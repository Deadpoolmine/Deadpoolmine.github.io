// Node 22 (Pages runner). Read only the author's public lists, never article detail URLs.
const fs = require('node:fs');
const { setTimeout: wait } = require('node:timers/promises');
const cheerio = require('cheerio');
const owner = 'weixin_44465434';
const file = 'source/_data/csdn_views.json';
const cache = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const updated = new Set();

function record(id, views) {
  if (!/^\d+$/.test(id) || !/^\d+$/.test(views) || !Number.isSafeInteger(Number(views))) return;
  cache[id] = Number(views);
  updated.add(String(id));
}

function request(url) {
  return new Promise((resolve, reject) => {
    const req = require('node:https').get(url, response => {
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error(`HTTP ${response.statusCode}`));
      }
      let text = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { text += chunk; });
      response.on('error', reject);
      response.on('end', () => resolve(text));
    });
    req.setTimeout(15000, () => req.destroy(new Error('Timeout')));
    req.on('error', reject);
  });
}

async function sync() {
  let pages = 1;
  let useApi = true;
  for (let page = 1; page <= Math.min(pages, 50); page++) {
    if (page > 1) await wait(5000);
    if (useApi) {
      try {
        const response = await request(`https://blog.csdn.net/community/home-api/v1/get-business-list?businessType=blog&username=${owner}&page=${page}&size=40`);
        const { data } = JSON.parse(response);
        if (!data?.list?.length || !(data.total > 0)) throw new Error('Invalid list');
        const before = updated.size;
        for (const item of data.list) record(item.articleId, item.viewCount);
        if (updated.size === before) throw new Error('No view counts');
        if (page === 1 && data.list.length < Math.min(40, data.total)) throw new Error('Short API page');
        pages = Math.ceil(data.total / 40);
        continue;
      } catch (error) {
        console.warn(`CSDN API: ${error.message}; trying public archive`);
        useApi = false;
        await wait(5000);
        page = 1;
      }
    }
    const url = `https://blog.csdn.net/${owner}/article/list/${page}`;
    let html;
    try {
      html = await request(url);
    } catch (error) {
      if (error.message !== 'HTTP 521') throw error;
      await wait(60000);
      html = await request(url);
    }
    const $ = cheerio.load(html);
    const total = Number(html.match(/var listTotal\s*=\s*(\d+)/)?.[1]);
    const size = Number(html.match(/var pageSize\s*=\s*(\d+)/)?.[1]);
    if (!total || !size || !$('.article-item-box').length) throw new Error('Invalid archive');
    pages = Math.ceil(total / size);
    $('.article-item-box').each((_, el) => {
      const box = $(el);
      const id = box.attr('data-articleid');
      if (box.find('h4 a').attr('href')?.split('?')[0] === `https://blog.csdn.net/${owner}/article/details/${id}`) {
        record(id, box.find('.read-num').first().text().trim().replace(/,/g, ''));
      }
    });
  }
}

sync().catch(error => console.warn(`Keeping previous counts: ${error.message}`)).finally(() => {
  if (updated.size) fs.writeFileSync(file, JSON.stringify(cache, null, 2) + '\n');
  console.log(`Updated ${updated.size} counts; ${Object.keys(cache).length} cached`);
});
