const assert = require('node:assert/strict');
const { load } = require('cheerio');
const taxonomy = require('./csdn-taxonomy.cjs');

const article = load(`
  <meta name="keywords" content="unrelated SEO terms">
  <a href="?from_tracking_code=tag_word">#c#</a>
  <a href="?from_tracking_code=tag_word">#c#</a>
  <a class="column-detail-name-link" href="/weixin_44465434/category_1.html">UI设计</a>
  <a class="column-detail-name-link" href="/weixin_44465434/category_2.html">Xamarin.Forms</a>
  <a class="special-column-name" href="/weixin_44465434/category_3.html">Other column</a>`);
assert.equal(taxonomy(article), 'categories: [["UI设计"],["Xamarin.Forms"]]\ntags: ["c#"]');
assert.equal(taxonomy(load('<meta name="keywords" content="vscode,ide,编辑器">')),
  'categories: []\ntags: ["vscode","ide","编辑器"]');
