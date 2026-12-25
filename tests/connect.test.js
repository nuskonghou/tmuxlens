'use strict';

// Classify real ssh prompts with the shipping code. No window or network is needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const read = name => readFileSync(join(__dirname, '..', name), 'utf8');
const pure = read('connect.js').split('const Login=')[0];
const ui = runInNewContext(pure + '\n({loginQuestion,pythonCommand})', { tr: zh => zh });

test('ssh prompts open the right kind of question', () => {
  const host = ui.loginQuestion("The authenticity of host '[gpu.example.com]:2222 ([192.0.2.7]:2222)' can't be established.\nED25519 key fingerprint is SHA256:AbC/123+x.\nThis key is not known by any other names\nAre you sure you want to continue connecting (yes/no/[fingerprint])? ");
  assert.deepEqual([host.kind, host.host, host.print], ['host', '[gpu.example.com]:2222 ([192.0.2.7]:2222)', 'SHA256:AbC/123+x']);
  for (const prompt of ["root@gpu.example.com's password: ", '(root@gpu.example.com) Password: ']) {
    const q = ui.loginQuestion(prompt);
    assert.deepEqual([q.kind, q.account], ['password', 'root@gpu.example.com']);
  }
  const key = ui.loginQuestion("Enter passphrase for key 'C:\\Users\\me/.ssh/id_ed25519': ");
  assert.deepEqual([key.kind, key.file], ['passphrase', 'id_ed25519']);
  for (const prompt of ['(u@h) Verification code: ', 'One-time password (OATH) for `u\': ', 'Duo two-factor login', '请输入动态口令：']) {
    assert.equal(ui.loginQuestion(prompt).kind, 'code', prompt);
  }
  assert.equal(ui.loginQuestion('Continue? ').kind, 'other');
});

test('the Python command fits the account and unknown systems get none', () => {
  assert.equal(ui.pythonCommand('apt-get', false), 'sudo apt-get update && sudo apt-get install -y python3');
  assert.equal(ui.pythonCommand('dnf', true), 'dnf install -y python3');
  assert.equal(ui.pythonCommand('', true), '');
});

test('remote.sh survives being joined into one single-quoted argument', () => {
  const lines = read('remote.sh').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
  assert.ok(lines.length > 10);
  for (const line of lines) {
    assert.ok(!line.includes("'"), line);
    assert.ok(!/\\"/.test(line) && !line.endsWith('\\'), line);
    assert.match(line, /(?:;|\{|&&|\bthen|\bdo)$/, line);
  }
});
