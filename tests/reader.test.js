'use strict';

// Run with node tests/reader.test.js. All inputs are synthetic terminal screens.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'src', 'ui', 'reading.js'), 'utf8');
function loadReader(en) {
  const { messages } = runInNewContext(source + '\nReader', {
    I18n: { en }, tr: (zh, english) => en ? english : zh
  }, { filename: 'reading.js' });
  // Use local arrays so strict comparisons don't depend on the VM's prototypes.
  return (agent, screen) => Array.from(messages(screen, { agent }), b => [b.type, b.text]);
}
const parse = loadReader(false);

test('Codex keeps a submitted prompt but removes the live placeholder and wrapped footer', () => {
  const screen = '› Ask Codex to do anything\n• \x1b[1mDone\x1b[0m\n› Ask Codex to do anything\n' +
    'Model v1 · ~/demo · Title\n← for agents · ? for shortcuts\n⚠ 2 warnings ·\nf2 to view';
  assert.deepEqual(parse('Codex', screen), [['user', 'Ask Codex to do anything'], ['reply', 'Done']]);
});

test('Claude spinner frames produce a stable row without update notices', () => {
  const footer = '\n────────\n❯\n────────\n⏵⏵ auto mode on\n        ✔ Update installed · Restart\n        to update';
  for (const frame of ['· Thinking... (1s)', '✻ Thinking… (3s · 123 tokens)']) {
    assert.deepEqual(parse('Claude', frame + footer), [['activity', 'Thinking…']]);
  }
  assert.deepEqual(parse('Claude', '✻ Cooked for 3s' + footer), [['status', '✻ Cooked for 3s']]);
});

test('role-prefixed code and math protect prompt, tool and table lookalikes', () => {
  const screen = '› ```text\n  ● Bash(test)\n  › Ask Codex to do anything\n  ```\n' +
    '• $$\n  |a| = 1\n  |b| = 2\n  $$\n› next\n• ok';
  assert.deepEqual(parse('Codex', screen), [
    ['user', '```text\n● Bash(test)\n› Ask Codex to do anything\n```'],
    ['reply', '$$\n|a| = 1\n|b| = 2\n$$'], ['user', 'next'], ['reply', 'ok']
  ]);
});

test('Markdown and terminal tables retain their first row as the header', () => {
  const table = [['reply', '| x | y |\n| --- | --- |\n| 1 | 2 |']];
  assert.deepEqual(parse('Codex', '• | x | y |\n  | --- | --- |\n  | 1 | 2 |'), table);
  assert.deepEqual(parse('Claude', '● ┌───┬───┐\n  │ x │ y │\n  ├───┼───┤\n  │ 1 │ 2 │\n  └───┴───┘'), table);
});

test('permission choices stay visible and separate from unsent drafts', () => {
  const menu = '  1. Yes\n› 2. No\nPress enter to confirm or esc to cancel';
  assert.deepEqual(parse('Codex', menu), [['choices', menu]]);
  const composer = text => '────────\n❯ ' + text + '\n────────\n? for shortcuts';
  assert.deepEqual(parse('Claude', composer('1. Yes\n  2. No')), [['choices', '❯ 1. Yes\n  2. No']]);
  assert.deepEqual(parse('Claude', composer('draft')), [['draft', 'draft']]);
});

test('numbered requests beginning with action verbs remain user messages', () => {
  assert.deepEqual(parse('Codex', '› 1. 继续训练\n  2. 汇报结果\n\n• 开始执行'), [
    ['user', '1. 继续训练\n2. 汇报结果'], ['reply', '开始执行']
  ]);
  assert.deepEqual(parse('Codex', '› 1. Update the docs\n\n• Done'), [
    ['user', '1. Update the docs'], ['reply', 'Done']
  ]);
});

test('approval and update menus can appear without a keyboard hint', () => {
  for (const menu of ['› 1. Yes, continue', '› 1. Update now\n  2. Skip\n  3. Skip until next version']) {
    assert.deepEqual(parse('Codex', menu), [['choices', menu]]);
  }
  const approval = '❯ 1. 允许\n  2. 拒绝';
  assert.deepEqual(parse('Claude', approval), [['choices', approval]]);
});

test('a blank line inside tool output does not turn its closing fence into a new code block', () => {
  const screen = '• Ran cat example.md\n  └ ```sh\n    echo a\n\n    echo b\n    ```\n\n' +
    '• Read this first:\n    1. Open the file.';
  const blocks = parse('Codex', screen);
  assert.deepEqual(blocks.map(b => b[0]), ['tool', 'reply']);
  assert.match(blocks[0][1], /echo a\n\n +echo b\n +```$/);
  assert.match(blocks[1][1], /^Read this first:/);
});

test('switching UI language translates only the generated tool hint', () => {
  const screen = '❯ 连接\n● Bash(echo 终端)\n  ⎿  终端\n     … +7 lines (ctrl+o to expand)\n\n' +
    '● 我的服务器\n  • 重连\n  • 新建 tmux 会话';
  for (const [read, hint] of [[parse, '… 另有 7 行（见终端）'], [loadReader(true), '… 7 more lines (see terminal)']]) {
    assert.deepEqual(read('Claude', screen), [
      ['user', '连接'], ['tool', '● Bash(echo 终端)\n⎿  终端\n' + hint],
      ['reply', '我的服务器\n- 重连\n- 新建 tmux 会话']
    ]);
  }
});
