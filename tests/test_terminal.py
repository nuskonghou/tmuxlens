"""Scrollback paging with the SSH bridge, including an isolated tmux when available."""
import json
import os
import queue
import shlex
import shutil
import sys
import time
import unittest
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src' / 'remote'))
import bridge as b


class TerminalTests(unittest.TestCase):
    def test_read_an_older_page_as_output_arrives(self):
        query = dict(op='scrollback', stream=7, before=1000)
        view = SimpleNamespace(request={'stream': 7, 'pane': '%3'})
        pane = dict(id='%3', alternate=False, history=1512)
        with patch.object(b, 'observers', {0: view}), patch.object(b, 'check', return_value=pane), \
                patch.object(b, 'run', return_value='1512\n'+''.join('line %d\n' % i for i in range(800, 1004))) as run:
            page = b.rpc(query)
            run.assert_called_once_with('display-message', '-p', '-t', '%3', '#{history_size}', ';',
                                        'capture-pane', '-ep', '-S', '-712', '-E', '-509', '-t', '%3')
            self.assertEqual(page['anchor'], ['line %d' % i for i in range(1000, 1004)])
            self.assertEqual((page['before'], len(page['lines'])), (800, 200))
            self.assertTrue(b.rpc(dict(query, stream=8))['changed'])
            pane['alternate'] = True
            self.assertTrue(b.rpc(query)['changed'])
            pane.update(alternate=False, history=800)
            self.assertTrue(b.rpc(query)['changed'])
            with self.assertRaises(ValueError):
                b.rpc(dict(query, before='-1'))
            self.assertEqual(run.call_count, 1)

    def busy_pane(self, growth, alternate=0):
        """A pane 10 rows high that prints more rows after every tmux command. Row n holds 'row n'."""
        pane = SimpleNamespace(history=1500, growth=growth, alternate=alternate, calls=0)
        def run(*args):
            pane.calls += 1
            out = ''
            if 'display-message' in args:
                fmt = args[args.index('display-message')+4]
                out += str(pane.history) if fmt == '#{history_size}' else '\t'.join(map(str, (
                    '1:%3:9', 80, 10, 0, 0, 1, pane.alternate, 0, 0, pane.history, 0, 0, 'bash', '/tmp')))
                out += '\n'
            if 'capture-pane' in args:
                start = int(args[args.index('-S')+1])
                end = int(args[args.index('-E')+1]) if '-E' in args else 9
                out += ''.join('row %d\n' % i for i in range(max(0, pane.history+start), pane.history+end+1))
            pane.history += pane.growth
            return out
        return pane, run

    def test_history_count_matches_the_rows_while_output_arrives(self):
        pane, run = self.busy_pane(7)
        frames = []
        view = b.TerminalView.__new__(b.TerminalView)
        view.request = dict(pane='%3', token=b.MACHINE+':1:%3:9', stream=1)
        view.wake, view.stopped = SimpleNamespace(wait=lambda seconds: False, clear=lambda: None), False
        def emit(frame):
            frames.append(frame)
            view.stopped = 'error' in frame or len(frames) == 6
            pane.alternate = int(len(frames) in (3, 4))
        with patch.object(b, 'run', run), patch.object(b, 'emit', emit):
            view.stream()
        rows = []
        for frame in frames:
            rows = rows[frame['drop']:][:frame['keep']]+frame['lines']
            if frame['alternate']:
                self.assertEqual((frame['before'], len(rows)), (0, 10))
            else:
                self.assertEqual((rows[0], len(rows)), ('row %d' % frame['before'], 210))
        self.assertEqual([f['alternate'] for f in frames], [0, 0, 0, 1, 1, 0])

    def test_an_older_page_is_found_again_after_new_output(self):
        pane, run = self.busy_pane(7)
        view = SimpleNamespace(request={'stream': 7, 'pane': '%3'})
        query = dict(op='scrollback', stream=7, before=1000)
        def check(*args, **kwargs):
            pane.history += 7
            return dict(id='%3', alternate=False, history=pane.history-7)
        with patch.object(b, 'observers', {0: view}), patch.object(b, 'check', check), patch.object(b, 'run', run):
            self.assertTrue(b.rpc(query)['changed'])
            self.assertEqual(pane.calls, 6)
            pane.growth = 0
            page = b.rpc(query)
        self.assertEqual((page['before'], page['lines'][0], len(page['lines'])), (800, 'row 800', 200))
        self.assertEqual(page['anchor'], ['row %d' % i for i in range(1000, 1004)])

    def test_capture_size_guard_keeps_complete_lines(self):
        self.assertEqual(b.terminal_lines('x'*700001+'\n\x1b[36mnext\n\n'), ['\x1b[36mnext', ''])

    @unittest.skipUnless(os.name == 'posix' and shutil.which('tmux'), 'requires local tmux')
    def test_native_mouse_only_while_the_app_requests_it(self):
        socket = 'lens-test-'+uuid.uuid4().hex
        program = r"""
import os, tty
tty.setraw(0)
os.write(1,b'\x1b[?1049h\x1b[?1000h\x1b[?1006hready')
for key in b'\x1b[<64;3;2M' * 4:
    assert os.read(0,1)==bytes([key])
os.write(1,b'\x1b[?1000l\x1b[?1006ldone')
os.read(0,1)
"""
        with patch.object(b,'TMUX',['tmux','-u','-f','/dev/null','-L',socket]),patch.dict(os.environ,{'TMUX':''}):
            pid=b.run('new-session','-d','-P','-F','#{pane_id}','-s','test',
                      'exec '+shlex.quote(sys.executable)+' -c '+shlex.quote(program)).strip()
            try:
                def wait_for(text):
                    deadline=time.monotonic()+5
                    while text not in b.run('capture-pane','-p','-t',pid):
                        self.assertLess(time.monotonic(),deadline)
                        time.sleep(.03)
                wait_for('ready')
                p=b.parse_pane(b.run('display-message','-p','-t',pid,b.FORMAT).rstrip('\n'))
                observer=SimpleNamespace(request=dict(stream=3,pane=pid,token=p['token']),wake=SimpleNamespace(set=lambda:None))
                with patch.object(b,'observers',{0:observer}):
                    q=dict(op='wheel',stream=3,command=p['cmd'],x=3,y=2,up=True)
                    self.assertFalse(b.rpc(dict(q,stream=2)))
                    self.assertFalse(b.rpc(dict(q,command='other')))
                    self.assertFalse(b.rpc(dict(q,x=0)))
                    for count in (0,13,True,1.5):
                        self.assertFalse(b.rpc(dict(q,count=count)))
                    self.assertTrue(b.rpc(q))
                    self.assertTrue(b.rpc(dict(q,count=3)))
                    wait_for('done')
                    self.assertFalse(b.rpc(q))
            finally:
                b.run('kill-server')

    @unittest.skipUnless(os.name == 'posix' and shutil.which('tmux'), 'requires local tmux')
    def test_choice_confirmation_requires_the_new_tmux_screen(self):
        socket = 'lens-test-'+uuid.uuid4().hex
        program = r"""
import os, tty
tty.setraw(0)
def wait(keys):
    for key in keys:
        assert os.read(0, 1) == bytes([key])
os.write(1, b'first row')
wait(b'\x1b[B\x1b[B')
os.write(1, b'\r\nthird row')
wait(b'\r')
os.write(1, b'\r\nconfirmed')
os.read(0, 1)
"""
        with patch.object(b, 'TMUX', ['tmux', '-u', '-f', '/dev/null', '-L', socket]), \
                patch.dict(os.environ, {'TMUX': ''}), patch.object(b, 'agent', return_value='Codex'):
            pid = b.run('new-session', '-d', '-P', '-F', '#{pane_id}', '-s', 'test',
                        'exec '+shlex.quote(sys.executable)+' -c '+shlex.quote(program)).strip()
            try:
                def screen(needle):
                    deadline = time.monotonic()+5
                    while time.monotonic()<deadline:
                        if needle in b.run('capture-pane', '-p', '-t', pid):
                            p = b.parse_pane(b.run('display-message', '-p', '-t', pid, b.FORMAT).rstrip('\n'))
                            q = dict(op='menu-key', pane=pid, token=p['token'], command=p['cmd'], lines=30)
                            return dict(q, tail=b._STYLES.sub('', b.run('capture-pane', '-epJ', '-t', pid)).strip())
                        time.sleep(.03)
                    self.fail('Missing row '+needle)
                before = screen('first row')
                self.assertTrue(b.rpc(dict(before, key='Down', count=2)))
                after = screen('third row')
                self.assertFalse(b.rpc(dict(before, key='Enter')))
                self.assertTrue(b.rpc(dict(after, key='Enter')))
                screen('confirmed')
            finally:
                b.run('kill-server')

    @unittest.skipUnless(os.name == 'posix' and shutil.which('tmux'), 'requires local tmux')
    def test_snapshot_tells_which_line_holds_the_cursor(self):
        socket = 'lens-test-'+uuid.uuid4().hex
        program = r"""
import os, tty
tty.setraw(0)
os.write(1, b'\r\n'.join(b'row %d' % i for i in range(60)) + b'\r\n\r\n\x1b[4A\x1b[?25h')
os.read(0, 1)
os.write(1, b'\x1b[?25l')
os.read(0, 1)
"""
        with patch.object(b, 'TMUX', ['tmux', '-u', '-f', '/dev/null', '-L', socket]), \
                patch.dict(os.environ, {'TMUX': ''}):
            pid = b.run('new-session', '-d', '-P', '-F', '#{pane_id}', '-s', 'test', '-x', '80', '-y', '20',
                        'exec '+shlex.quote(sys.executable)+' -c '+shlex.quote(program)).strip()
            try:
                def snap(done, tag=''):
                    deadline = time.monotonic()+5
                    while time.monotonic() < deadline:
                        p = b.parse_pane(b.run('display-message', '-p', '-t', pid, b.FORMAT).rstrip('\n'))
                        result = b.snapshot(dict(pane=pid, token=p['token'], command=p['cmd'], lines=30, tag=tag))
                        if done(result): return result
                        time.sleep(.03)
                    self.fail('No such screen')
                shown = snap(lambda r: 'row 59' in r.get('text', '') and r['cursor'] is not None)
                self.assertEqual(shown['text'].split('\n')[shown['cursor']].strip(), 'row 57')
                b.run('send-keys', '-t', pid, 'x')
                # Only the cursor changed, and the picture still counts as new.
                hidden = snap(lambda r: r['cursor'] is None, shown['tag'])
                self.assertEqual(hidden['text'], shown['text'])
            finally:
                b.run('kill-server')

    @unittest.skipUnless(os.name == 'posix' and shutil.which('tmux'), 'requires local tmux')
    def test_scroll_to_first_line_of_a_long_pane(self):
        socket = 'lens-test-'+uuid.uuid4().hex
        with patch.object(b, 'TMUX', ['tmux', '-u', '-f', '/dev/null', '-L', socket]), \
                patch.dict(os.environ, {'TMUX': ''}):
            b.run('new-session', '-d', '-s', 'test', 'sleep 60')
            try:
                b.run('set', '-g', 'history-limit', '10000')
                pid = b.run('new-window', '-d', '-P', '-F', '#{pane_id}', '-t', 'test:',
                            r'''i=0; while [ "$i" -lt 4300 ]; do
                            printf '\033[32mrow %04d\033[0m\n' "$i"; i=$((i+1)); done; exec cat''').strip()
                deadline = time.monotonic()+6
                while 'row 4299' not in b.run('capture-pane', '-p', '-t', pid):
                    self.assertLess(time.monotonic(), deadline)
                    time.sleep(.05)
                p = b.parse_pane(b.run('display-message', '-p', '-t', pid, b.FORMAT).rstrip('\n'))
                frames = queue.Queue()
                # Exercise the serialized wire format too, including the desktop fast path.
                def collect(line, **kwargs):
                    frames.put(line)

                def read_frame():
                    line = frames.get(timeout=4)
                    self.assertTrue(line.startswith('{"id":0,"stream":1,'))
                    return json.loads(line)

                with patch.object(b, 'print', collect, create=True), patch.object(b, 'observers', {}):
                    b.rpc(dict(op='watch', pane=pid, token=p['token'], stream=1))
                    try:
                        frame = read_frame()
                        lines, before = frame['lines'], frame['before']
                        self.assertGreater(before, 3200)
                        self.assertEqual(len(lines),frame['h']+b.TERMINAL_PAGE_ROWS)
                        b.run('send-keys', '-t', pid, 'more', 'Enter')
                        delta = read_frame()
                        self.assertGreater(delta['keep'], b.TERMINAL_PAGE_ROWS-30)
                        self.assertLess(len(delta['lines']), 8)
                        while before:
                            page = b.rpc(dict(op='scrollback', stream=1, before=before))
                            self.assertEqual(page['anchor'], lines[:4])
                            self.assertLess(page['before'], before)
                            lines, before = page['lines'] + lines, page['before']
                        self.assertEqual(lines[:4300], ['\x1b[32mrow %04d\x1b[39m' % i for i in range(4300)])
                    finally:
                        b.stop_view()
            finally:
                b.run('kill-server')


if __name__ == '__main__':
    unittest.main()
