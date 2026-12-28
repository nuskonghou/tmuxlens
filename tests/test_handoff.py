"""Handing a project over: what travels, how it arrives, and how the next agent starts."""
import base64
import gzip
import io
import json
import os
import shlex
import shutil
import stat
import sys
import tarfile
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src' / 'remote'))
import bridge as b

HELP = """
  --effort <level>                      Effort level for the current session
                                        (low, medium, high, xhigh, max)
  --model <model>                       Model for the current session. Use an
                                        alias for the latest model (e.g.
                                        'fable', 'opus', or 'sonnet') or a
                                        model's full name.
  -n, --name <name>                     Set a display name
"""


@unittest.skipUnless(os.name == 'posix', 'the bridge runs on Linux and macOS')
class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.top = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.top)
        self.old, self.new = self.top+'/old/vla', self.top+'/new/vla'
        self.folder = self.old+'/.tmuxlens/1'
        self.put('.tmuxlens/.gitignore', b'*\n')
        self.put('.tmuxlens/1/HANDOFF.md', '# 交接\n'.encode())
        self.put('src/train.py', b'print(1)\n'*3000)
        self.put('src/run.sh', b'#!/bin/sh\n', 0o755)
        self.put('src/__pycache__/train.pyc')
        self.put('src/实验 一.yaml', b'lr: 1\n')
        self.put('.env', b'KEY=1')
        self.put('.env.example', b'KEY=')
        self.put('keys/server.pem')
        self.put('venv/pyvenv.cfg')
        self.put('venv/bin/python')
        self.put('results/log.bin', os.urandom(700000))
        os.symlink('train.py', self.old+'/src/link.py')
        os.symlink('/etc', self.old+'/data')

    def put(self, name, data=b'x', mode=0o644, root=None):
        path = os.path.join(root or self.old, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as f: f.write(data)
        os.chmod(path, mode)

    def body(self, name, root=None):
        with open(os.path.join(root or self.new, name), 'rb') as f: return f.read()

    def carry(self, picked, name='.tmuxlens/1/HANDOFF.md', path=None):
        """The same calls as the app makes, with several reads and writes under way at once."""
        path = path or self.new
        self.assertEqual(b.handoff(dict(action='receive', key='u', path=path, id=65)), path)
        b.handoff(dict(action='pack', key='d', root=self.old, folder=self.folder, picked=picked, name=name))
        offset, end = 0, False
        while not end:
            pieces = [b.handoff(dict(action='read', key='d', offset=offset+i*b.CHUNK)) for i in range(6)]
            for piece in pieces:
                if end: self.assertEqual(piece['data'], '')
                else: b.transfer(dict(op='write', key='u', offset=offset, data=piece['data']))
                offset += len(base64.b64decode(piece['data']))
                end = piece['end']
        b.transfer(dict(op='cancel', key='d'))
        self.assertFalse(b.downloads)
        return b.handoff_unpack(dict(key='u'))

    def test_chosen_folders_arrive_unchanged_without_secrets_and_environments(self):
        done = self.carry(['src', 'results', '.env', '.env.example', 'keys', 'venv', 'data'])
        self.assertEqual(done, dict(files=7, kept=[], more=0))
        for name in ('src/train.py', 'src/实验 一.yaml', 'results/log.bin', '.env.example', '.tmuxlens/1/HANDOFF.md'):
            self.assertEqual(self.body(name), self.body(name, self.old))
        self.assertTrue(os.stat(self.new+'/src/run.sh').st_mode & stat.S_IXUSR)
        self.assertEqual(os.readlink(self.new+'/src/link.py'), 'train.py')
        self.assertEqual(sorted(os.listdir(self.new)), ['.env.example', '.tmuxlens', 'keys', 'results', 'src'])
        self.assertEqual(sorted(os.listdir(self.new+'/.tmuxlens')), ['.gitignore', '1'])
        self.assertEqual(os.listdir(self.new+'/keys'), [])
        self.assertFalse(os.path.exists(self.new+'/src/__pycache__'))
        self.assertFalse(b.uploads)

    def test_files_that_are_already_there_stay(self):
        self.put('src/train.py', b'mine', root=self.new)
        os.makedirs(self.top+'/elsewhere')
        os.symlink(self.top+'/elsewhere', self.new+'/results')
        done = self.carry(['src', 'results'])
        self.assertEqual(sorted(done['kept']), ['results/log.bin', 'src/train.py'])
        self.assertEqual(self.body('src/train.py'), b'mine')
        self.assertEqual(os.listdir(self.top+'/elsewhere'), [])
        # A second try after a broken connection finds its own files and does not complain.
        self.assertEqual(self.carry(['src/run.sh'])['kept'], [])

    def test_a_package_for_this_computer_opens_with_any_tar(self):
        pack = b.Package(self.old, ['src'], self.folder+'/HANDOFF.md', 'HANDOFF.md')
        data, end = b'', False
        while not end:
            piece = pack.read(len(data))
            data += base64.b64decode(piece['data'])
            end = piece['end']
        self.assertEqual(pack.done, sum(len(self.body(n, self.old)) for n in ('.tmuxlens/1/HANDOFF.md', 'src/train.py', 'src/run.sh', 'src/实验 一.yaml')))
        with tarfile.open(fileobj=io.BytesIO(data)) as tar:
            self.assertEqual(tar.getnames(), ['HANDOFF.md', 'src', 'src/link.py', 'src/run.sh', 'src/train.py', 'src/实验 一.yaml'])

    def test_a_log_that_shrinks_while_it_is_read_does_not_break_the_archive(self):
        self.put('a.log', b'1'*600000)
        pack = b.Package(self.old, ['a.log', 'src'], self.folder+'/HANDOFF.md', 'HANDOFF.md')
        real = open
        def shrinking(path, *args, **kw):
            f = real(path, *args, **kw)
            if str(path).endswith('a.log'): os.truncate(path, 100000)
            return f
        with patch.object(b, 'open', shrinking, create=True): piece = pack.read(0)
        self.assertTrue(piece['end'])
        with tarfile.open(fileobj=io.BytesIO(base64.b64decode(piece['data']))) as tar:
            self.assertEqual(tar.getmember('a.log').size, 600000)
            self.assertIn('src/train.py', tar.getnames())

    def test_damaged_or_hostile_archives_are_refused(self):
        os.makedirs(self.new)
        def archive(*names):
            box = io.BytesIO()
            with tarfile.open(fileobj=box, mode='w:gz') as tar:
                for name in names:
                    info = tarfile.TarInfo(name)
                    info.size = 3
                    tar.addfile(info, io.BytesIO(b'bad'))
            path = self.top+'/in.tar.gz'
            with open(path, 'wb') as f: f.write(box.getvalue())
            return path
        for name in ('/tmp/lens-bad', '../bad', 'a/../../bad'):
            with self.assertRaises(ValueError): b.unpack(archive(name), self.new)
        self.assertEqual(os.listdir(self.top+'/new'), ['vla'])
        path = archive('ok')
        with open(path, 'r+b') as f:
            f.seek(-8, os.SEEK_END)
            f.write(b'\0\0\0\0')
        with self.assertRaises(OSError): b.unpack(path, self.new)

    def test_the_list_starts_with_what_the_agent_recommends(self):
        self.assertEqual(b.handoff_state(dict(folder=self.folder))['pack'], '')
        self.put('.tmuxlens/1/pack.json', b'[{"path": "src", "rea')
        self.assertEqual(b.handoff_state(dict(folder=self.folder))['pack'], '')
        self.put('.tmuxlens/1/pack.json', json.dumps([
            dict(path='src/', reason='代码', level='normal'), dict(path=self.old+'/results', reason='结果', level='high'),
            dict(path='/scratch/data', reason=''), dict(path='gone'), 'src']).encode())
        state = b.handoff_state(dict(folder=self.folder))
        self.assertTrue(state['doc'] and state['pack'])
        found = b.handoff_contents(dict(root=self.old, folder=self.folder))
        self.assertEqual([(i['path'], i['reason'], i['must']) for i in found['items']], [('results', '结果', True), ('src', '代码', False)])
        self.assertEqual((found['items'][0]['size'], found['items'][0]['files'], found['items'][0]['partial']), (700000, 1, False))
        self.assertEqual(found['left'], ['/scratch/data'])
        # What the user adds is measured in the same way, without the list of the agent.
        more = b.handoff_contents(dict(root=self.old, folder=self.folder, added=['keys', '.env', 'venv', '../x', 'src/__pycache__', 'gone']))
        self.assertEqual([(i['path'], i['dir'], i['files']) for i in more['items']], [('keys', True, 0)])
        self.assertEqual(sorted(more['left']), ['../x', '.env', 'keys/server.pem', 'src/__pycache__', 'venv'])

    def test_each_conversation_keeps_one_document(self):
        def ask(action, token='m:1:%1:9'): return b.handoff(dict(action=action, token=token))
        with patch.object(b, 'check', return_value=dict(path=self.old)):
            self.assertIsNone(ask('last'))
            made = ask('begin')
            self.assertEqual(ask('begin'), made)
            self.assertNotEqual(ask('begin', 'm:1:%2:8')['folder'], made['folder'])
            folder = os.path.relpath(made['folder'], self.old)
            self.put(folder+'/HANDOFF.md', '# 交接\n'.encode())
            self.assertIsNone(ask('last'))
            self.put(folder+'/pack.json', b'["src"]')
            last = ask('last')
            self.assertEqual((last['root'], last['folder'], last['age'] < 60, last['title']), (self.old, made['folder'], True, ''))
            # Another conversation is offered it once this one is gone, but never in place of its own.
            with patch.object(b, 'panes', return_value=[dict(token='m:1:%1:9')]):
                self.assertIsNone(ask('last', 'm:1:%2:8'))
            with patch.object(b, 'panes', return_value=[dict(token='m:1:%2:8')]):
                self.put('.tmuxlens/20261228-065510/HANDOFF.md', '前言\n\n## 交接：抓取策略\n'.encode())
                self.put('.tmuxlens/20261228-065510/pack.json', b'[]')
                os.utime(os.path.join(made['folder'], 'HANDOFF.md'), (1000, 1000))
                found = ask('last', 'm:1:%2:8')
                self.assertEqual((found['folder'], found['title']), (self.old+'/.tmuxlens/20261228-065510', '交接：抓取策略'))
                self.assertEqual(ask('last')['folder'], made['folder'])

    def test_the_document_ends_with_the_latest_list_of_files(self):
        path = self.folder+'/HANDOFF.md'
        os.chmod(path, 0o400)
        os.utime(path, (1000, 1000))
        def note(text): return b.handoff(dict(action='note', folder=self.folder, text=text))
        note('## 文件\n- `src/`')
        text = note('## 文件\n- `results/`')
        self.assertEqual(text, '# 交接\n\n<!-- tmuxlens -->\n## 文件\n- `results/`\n<!-- /tmuxlens -->\n')
        self.assertEqual(self.body('.tmuxlens/1/HANDOFF.md', self.old), text.encode())
        info = os.stat(path)
        self.assertEqual((stat.S_IMODE(info.st_mode), info.st_mtime), (0o600, 1000))
        self.assertEqual(sorted(os.listdir(self.folder)), ['HANDOFF.md'])
        # The other side gets the new document in place of the one from an earlier handoff.
        self.put('.tmuxlens/1/HANDOFF.md', b'old', 0o400, self.new)
        self.assertEqual(self.carry(['src'])['kept'], [])
        self.assertEqual(self.body('.tmuxlens/1/HANDOFF.md'), text.encode())
        self.assertTrue(os.stat(self.new+'/.tmuxlens/1/HANDOFF.md').st_mode & stat.S_IWUSR)

    def test_overlapping_choices_travel_once_and_nothing_outside_is_taken(self):
        self.assertEqual(b.chosen(self.old, ['src/train.py', 'src', './src', '../other', '/etc/passwd', '.', 'srcs']), ['src', 'srcs'])

    def test_the_target_folder_is_described_before_anything_is_created(self):
        look = b.handoff_look(dict(path=self.top+'/not/yet/there'))
        self.assertEqual((look['exists'], look['ok']), (False, True))
        self.assertFalse(os.path.exists(self.top+'/not'))
        self.assertEqual(b.handoff_look(dict(path=self.old+'/src'))['items'], 5)
        self.assertFalse(b.handoff_look(dict(path=self.old+'/.env'))['ok'])

    def test_a_canceled_handoff_leaves_nothing_behind(self):
        def cancel(path):
            b.handoff(dict(action='receive', key='u', path=path, id=65))
            b.transfer(dict(op='cancel', key='u'))
        cancel(self.new)
        self.assertFalse(os.path.exists(self.new))
        os.makedirs(self.new)
        cancel(self.new)
        self.assertEqual(os.listdir(self.new), [])

    def test_the_folder_for_the_notes_stays_out_of_git(self):
        project = self.top+'/fresh'
        os.makedirs(project)
        with patch.object(b, 'check', return_value=dict(path=project)):
            made = b.handoff(dict(action='begin', token='m:1:%1:9'))
        self.assertEqual(made['root'], project)
        self.assertTrue(os.path.isdir(made['folder']))
        self.assertEqual(self.body('.tmuxlens/.gitignore', project), b'*\n')


class StartTests(unittest.TestCase):
    def test_model_effort_and_first_message_reach_the_agent_unchanged(self):
        text = '请先读 `HANDOFF.md`，\n别动 \'A\' 和 "B" $HOME 100% # 完'
        with patch.object(b.shutil, 'which', lambda name, path=None: '/bin/'+name):
            claude = b.launch_command('claude', dict(model='opus', effort='high', text=text))
            codex = b.launch_command('codex', dict(model='gpt-6.2-sol', effort='xhigh', text=text))
            plain = b.launch_command('codex', dict(text=text))
            for bad in (dict(model='--help', text=''), dict(model='a b', text=''), dict(effort='high"', text='')):
                with self.assertRaises(ValueError): b.launch_command('codex', bad)
            self.assertEqual(b.launch_command('claude'), 'exec /bin/claude')
        self.assertEqual(shlex.split(claude), ['exec', '/bin/claude', '--model', 'opus', '--effort', 'high', text])
        self.assertEqual(shlex.split(codex), ['exec', '/bin/codex', '--model', 'gpt-6.2-sol', '-c', 'model_reasoning_effort="xhigh"', text])
        self.assertEqual(shlex.split(plain), ['exec', '/bin/codex', text])

    def test_an_agent_found_only_by_the_login_shell_gets_the_message_too(self):
        with patch.object(b.shutil, 'which', return_value=None), patch.object(b, 'login_which', return_value='x'), \
                patch.object(b, 'user_shell', return_value='bash'):
            words = shlex.split(b.launch_command('claude', dict(text="it's fine")))
        self.assertEqual(words[:3], ['exec', 'bash', '-lic'])
        self.assertEqual(shlex.split(words[3]), ['claude', "it's fine"])

    def test_choices_come_from_the_installed_programs(self):
        models, levels = b.claude_options(HELP)
        self.assertEqual([m['id'] for m in models], ['fable', 'opus', 'sonnet'])
        self.assertEqual(levels, ['low', 'medium', 'high', 'xhigh', 'max'])
        self.assertEqual(b.claude_options('usage: claude'), ([], []))
        listed = json.dumps(dict(models=[
            dict(slug='gpt-a', display_name='GPT-A', visibility='list', supported_reasoning_levels=[dict(effort='low'), dict(effort='high')]),
            dict(slug='secret', visibility='hide')]))
        self.assertEqual(b.codex_models('WARNING: x\n'+listed+'\n'), [dict(id='gpt-a', name='GPT-A', efforts=['low', 'high'])])
        self.assertEqual(b.codex_models('error: unrecognized subcommand'), [])

    def test_slow_steps_do_not_hold_up_the_connection(self):
        out = io.StringIO()
        def slow(q):
            time.sleep(.3)
            return 'late'
        def lines():
            for q in (dict(id=65, op='handoff', action='agents'), dict(id=129, op='handoff', action='nonsense')):
                yield json.dumps(q).encode()+b'\n'
            time.sleep(.6)
        with patch.object(b, 'panes', return_value=[]), patch.object(b, 'HAS_TMUX', True), patch.dict(b.SLOW, agents=slow), \
                patch.object(b.sys, 'stdin', SimpleNamespace(buffer=lines())), patch('sys.stdout', out):
            b.serve()
        answers = [json.loads(line) for line in out.getvalue().splitlines()][1:]
        self.assertEqual([(a['id'], a['ok']) for a in answers], [(129, False), (65, True)])


if __name__ == '__main__':
    unittest.main()
