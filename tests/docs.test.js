'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, statSync } = require('node:fs');
const { join, dirname } = require('node:path');

const root = join(__dirname, '..');
const read = name => readFileSync(join(root, name), 'utf8');

function checkLinks(file, paths) {
  assert.ok(paths.length, file);
  for (const url of paths) {
    if (/^(?:https?:|#|data:)/.test(url)) continue;
    const path = join(root, dirname(file), url.split('#')[0]);
    assert.ok(statSync(path).isFile(), file + ' links to ' + url);
  }
}

test('README links and images resolve in both languages and the product tour', () => {
  for (const file of ['README.md', 'README.zh-CN.md', 'docs/README.md']) {
    const links = [...read(file).matchAll(/(?:\]\(|(?:src|srcset|href)=")([^")\s]+)/g)];
    checkLinks(file, links.map(match => match[1]));
  }
});

test('the product page can load its assets and localized screenshots locally', () => {
  const html = read('docs/index.html');
  checkLinks('docs/index.html', [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]));
  const shots = [...read('docs/site.js').matchAll(/['"](screenshots\/[^'"]+\.png)['"]/g)].map(m => m[1]);
  checkLinks('docs/site.js', shots);
  const variants = shots.filter(s => s.endsWith('.zh-CN.png'));
  assert.ok(variants.length);
  assert.deepEqual(variants.map(s => s.replace('.zh-CN.png', '.png')),
    shots.filter(s => !s.endsWith('.zh-CN.png')));
});
