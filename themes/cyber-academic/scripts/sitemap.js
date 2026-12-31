'use strict';

hexo.extend.generator.register('sitemap', function (locals) {
  const paths = new Set(['/', '/blog/']);
  for (const collection of [locals.pages, locals.posts]) {
    collection.each(page => {
      if (page.sitemap === false || page.published === false) return;
      paths.add(page.path.replace(/(^|\/)index\.html$/, '$1') || '/');
    });
  }

  const entries = Array.from(paths, path => {
    const url = new URL(path, hexo.config.url).href.replace(/&/g, '&amp;');
    return `  <url><loc>${url}</loc></url>`;
  });
  return {
    path: 'sitemap.xml',
    data: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>\n`
  };
});
