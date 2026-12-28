"""Several app windows on one SSH bridge: each has its own view, task states and uploads."""
import io
import json
import os
import shutil
import sys
import tempfile
import time
import unittest
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src' / 'remote'))
import bridge as b

ONE, TWO = 1, 2


def ask(window, serial, **q):
    return b.rpc(dict(q, id=serial*b.WINDOWS+window))


class WindowTests(unittest.TestCase):
    def test_a_view_belongs_to_the_window_that_opened_it(self):
        stopped = []
        def view(q):
            return SimpleNamespace(request=q, stop=lambda: stopped.append(b.window(q)))
        with patch.object(b, 'observers', {}), patch.object(b, 'monitors', {}), \
                patch.object(b, 'check'), patch.object(b, 'TerminalView', view):
            ask(ONE, 1, op='watch', stream=1)
            ask(TWO, 90000000, op='watch', stream=1)
            self.assertEqual(sorted(b.observers), [ONE, TWO])
            ask(ONE, 2, op='watch', stream=2)
            self.assertEqual(stopped, [ONE])
            ask(TWO, 3, op='unwatch', stream=9)
            self.assertIn(TWO, b.observers)
            self.assertTrue(b.rpc(dict(op='leave', id=TWO)))
            self.assertEqual((stopped, sorted(b.observers)), ([ONE, TWO], [ONE]))

    def test_leaving_cancels_only_the_uploads_of_that_window(self):
        with patch.object(b, 'uploads', dict(a=dict(window=ONE), b=dict(window=TWO))), \
                patch.object(b, 'observers', {}), patch.object(b, 'monitors', {}), patch.object(b, 'cancel') as cancel:
            b.rpc(dict(op='leave', id=TWO))
            cancel.assert_called_once_with('b')

    def test_a_joining_window_gets_the_current_state_as_an_answer(self):
        out = io.StringIO()
        lines = b''.join(json.dumps(q).encode()+b'\n' for q in (dict(id=5*64+TWO, op='hello'),))
        with patch.object(b, 'panes', return_value=[dict(id='%1')]), patch.object(b, 'HAS_TMUX', True), \
                patch.object(b.sys, 'stdin', SimpleNamespace(buffer=io.BytesIO(lines))), patch('sys.stdout', out):
            b.serve()
        first, second = [json.loads(line) for line in out.getvalue().splitlines()]
        self.assertTrue(first['ready'])
        self.assertEqual((second['id'], second['ok']), (322, True))
        self.assertNotIn('ready', second['value'])
        for key in ('host', 'home', 'panes', 'tmux', 'slurm'):
            self.assertEqual(second['value'][key], first[key])

    @unittest.skipUnless(os.name == 'posix' and shutil.which('tmux'), 'requires local tmux')
    def test_two_windows_follow_the_same_pane(self):
        frames = []
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, TMUX_TMPDIR=folder), \
                patch.object(b, 'observers', {}), patch.object(b, 'monitors', {}), \
                patch.object(b, 'print', lambda line, **k: frames.append(json.loads(line)), create=True):
            name = 'w'+uuid.uuid4().hex[:8]
            b.run('-f', '/dev/null', 'new-session', '-d', '-s', name, '-x', '80', '-y', '20', 'cat')
            try:
                p = b.panes()[0]
                where = dict(pane=p['id'], token=p['token'])
                ask(ONE, 1, op='watch', stream=4, **where)
                ask(TWO, 1, op='watch', stream=4, **where)
                def seen(window, text):
                    limit = time.monotonic()+5
                    while time.monotonic() < limit:
                        if any(f['id'] == window and text in ''.join(f.get('lines', [])) for f in list(frames)): return True
                        time.sleep(.03)
                    return False
                b.run('send-keys', '-t', p['id'], 'hello-both', 'Enter')
                self.assertTrue(seen(ONE, 'hello-both') and seen(TWO, 'hello-both'))
                b.rpc(dict(op='leave', id=ONE))
                time.sleep(.3)
                frames.clear()
                b.run('send-keys', '-t', p['id'], 'only-two', 'Enter')
                self.assertTrue(seen(TWO, 'only-two'))
                self.assertFalse([f for f in frames if f['id'] == ONE])
            finally:
                for key in list(b.observers): b.leave(key)
                b.run('kill-server')


if __name__ == '__main__':
    unittest.main()