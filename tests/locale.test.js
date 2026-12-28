'use strict';

// Run the real locale initializer over the labels from the shipping HTML.
// The small DOM stand-in only models properties used by locale.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const read = name => readFileSync(join(__dirname, '..', 'src', 'ui', name), 'utf8');
const html = read('index.html');
const script = read('locale.js');
const key = 'panedesk.language';

function boot(storage, language) {
  const labels = [...html.matchAll(/>([^<>]*[\u4e00-\u9fff][^<>]*)</g)].map(m => m[1]);
  const attrs = [...html.matchAll(/(?:aria-label|title|placeholder)="([^"]*)"/g)].map(m => m[1]);
  const texts = labels.map(data => ({ nodeType: 3, data }));
  const elements = attrs.map((attr, i) => ({
    childNodes: i ? [] : texts,
    hasAttribute: a => a === 'title',
    getAttribute: () => attr,
    setAttribute: (_, value) => { attrs[i] = value }
  }));
  const buttons = ['zh','en'].map(locale => ({
    dataset: { locale }, setAttribute: (_, value) => { buttons.find(b => b.dataset.locale === locale).pressed = value }
  }));
  const start = {hidden:false};
  const document = {documentElement:{}, getElementById: () => start,
    body:{querySelectorAll:()=>elements}, querySelectorAll:()=>buttons};
  const sent = [];
  const context = {document, navigator:{language}, Node:{TEXT_NODE:3}, localStorage:storage,
    window:{chrome:{webview:{postMessage:message=>sent.push(message.lang)}},
      addEventListener:(type,f)=>{if(type==='storage')context.changed=k=>f({key:k,newValue:storage.getItem(k)})}}};
  const ui = runInNewContext(script + '\nI18n',context);
  return {ui, texts, attrs, sent, start, buttons, document, changed:context.changed};
}
function prefs(initial) {
  const values = new Map(initial);
  return {getItem:k=>values.get(k), setItem:(k,v)=>values.set(k,v)};
}
test('English covers the shell and switching back leaves dynamically added content alone', () => {
  const storage=prefs();
  const {ui, texts, attrs, sent, start, buttons, document}=boot(storage,'zh-CN');
  const original=texts.map(t=>t.data);
  assert.ok(original.length>30);
  let updates=0; ui.onChange(()=>updates++);
  const remote={nodeType:3,data:'我的服务器'};
  texts.push(remote);
  buttons[1].onclick();
  assert.ok(ui.en);
  assert.equal(document.documentElement.lang,'en');
  assert.deepEqual(buttons.map(b=>b.pressed),['false','true']);
  const translated=[...texts.slice(0,-1).map(t=>t.data), ...attrs];
  assert.deepEqual(translated.filter(t=>/[\u4e00-\u9fff]/.test(t) && !['中文','语言 / Language'].includes(t.trim())), []);
  assert.equal(remote.data,'我的服务器');
  assert.equal(storage.getItem(key),'en');
  assert.equal(boot(storage,'zh-CN').ui.en,true);
  start.hidden=true;
  buttons[0].onclick();
  assert.equal(updates,1);
  start.hidden=false;
  buttons[0].onclick();
  assert.deepEqual(sent,['zh','en','zh']);
  assert.deepEqual(texts.slice(0,-1).map(t=>t.data),original);
});
test('locale preference takes priority over the system language and older installations stay in Chinese', () => {
  assert.equal(boot(prefs(),'en-US').ui.en,true);
  assert.equal(boot(prefs([['panedesk.recent.v1','{}']]),'en-US').ui.en,false);
  assert.equal(boot(prefs([[key,'en'],['panedesk.recent.v1','{}']]),'zh-CN').ui.en,true);
  assert.equal(boot(prefs([[key,'zh']]),'en-US').ui.en,false);
});
test('the language switch works when storage is unavailable', () => {
  const {ui, buttons}=boot({},'zh-CN');
  buttons[1].onclick();
  assert.equal(ui.en,true);
});
test('a language change in one window reaches the others', () => {
  const storage=prefs();
  const first=boot(storage,'zh-CN'), second=boot(storage,'zh-CN');
  let updates=0; second.ui.onChange(()=>updates++);
  first.buttons[1].onclick();
  second.changed('panedesk.zoom');
  assert.equal(second.ui.en,false);
  second.changed(key);
  assert.equal(second.ui.en,true);
  assert.equal(second.document.documentElement.lang,'en');
  assert.equal(updates,1);
});
