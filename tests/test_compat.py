"""Older or unusual servers: old Python and tmux, no hard links, fresh package indexes."""
import ast
import base64
import hashlib
import io
import os
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1] / 'src' / 'remote'
sys.path.insert(0, str(ROOT))
import bridge as b


class CompatTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = folder.name

    def patch(self, *args, **kw):
        p = patch.object(*args, **kw)
        self.addCleanup(p.stop)
        return p.start()

    def test_bridge_parses_on_python_36(self):
        ast.parse((ROOT/'bridge.py').read_text(encoding='utf8'), feature_version=(3, 6))

    def test_tmux_is_always_asked_for_utf8(self):
        self.assertEqual(b.TMUX[1:], ['-u', '-L', 'default'])

    def test_keys_fall_back_once_for_tmux_without_hex_support(self):
        self.patch(b, 'HEX_KEYS', True)
        calls = []

        def run(*args, data=None):
            calls.append((args, data))
            if '-H' in args:
                raise RuntimeError('usage: send-keys [-lXRM] [-N repeat-count] [-t target-pane] key ...')
        self.patch(b, 'run', side_effect=run)
        b.send_bytes('%1', b'\x1b[A\x00')
        b.send_bytes('%1', '你'.encode())
        self.assertEqual([c[0][0] for c in calls], ['send-keys', 'load-buffer', 'load-buffer'])
        self.assertEqual([c[1] for c in calls[1:]], [b'\x1b[A\x00', '你'.encode()])

    def test_other_send_errors_are_not_retried(self):
        self.patch(b, 'HEX_KEYS', True)
        run = self.patch(b, 'run', side_effect=RuntimeError("can't find pane: %1"))
        with self.assertRaises(RuntimeError):
            b.send_bytes('%1', b'x')
        run.assert_called_once()
        self.assertTrue(b.HEX_KEYS)

    def test_uploads_work_without_hard_links_and_never_overwrite(self):
        self.patch(b.os, 'link', side_effect=PermissionError('no hard links'))
        old, temp, fresh = (os.path.join(self.dir, n) for n in ('old', 'temp', 'fresh'))
        Path(old).write_text('keep')
        Path(temp).write_text('new')
        with self.assertRaises(FileExistsError):
            b.publish(temp, old)
        self.assertEqual(Path(old).read_text(), 'keep')
        b.publish(temp, fresh)
        self.assertEqual(Path(fresh).read_text(), 'new')
        self.assertFalse(os.path.exists(temp))

    def test_official_build_is_checked_before_it_is_installed(self):
        packed = io.BytesIO()
        with tarfile.open(fileobj=packed, mode='w:gz') as archive:
            member = tarfile.TarInfo('tmux')
            member.size = 7
            archive.addfile(member, io.BytesIO(b'program'))
        raw = packed.getvalue()
        self.patch(b, 'HOME', self.dir)
        self.patch(b.platform, 'machine', return_value='x86_64')
        run = self.patch(b.subprocess, 'run')
        target = Path(self.dir, '.local', 'bin', 'tmux')
        with self.assertRaises(ValueError):
            b.install_build(base64.b64encode(raw))
        run.assert_not_called()
        self.assertFalse(target.parent.exists())
        self.patch(b, 'TMUX_BUILDS', {'x86_64': ('x86_64', hashlib.sha256(raw).hexdigest())})
        run.side_effect = OSError('noexec')
        with self.assertRaises(OSError):
            b.install_build(base64.b64encode(raw))
        self.assertEqual(os.listdir(target.parent), [])
        run.side_effect = None
        b.install_build(base64.b64encode(raw))
        self.assertEqual(target.read_bytes(), b'program')
        self.assertEqual(os.listdir(target.parent), ['tmux'])

    def test_only_the_installed_build_gets_more_colors(self):
        self.patch(b, 'HOME', self.dir)
        run = self.patch(b, 'run', return_value='%1\n')
        for program, first in ((os.path.join(self.dir, '.local', 'bin', 'tmux'), 'if-shell'), ('/usr/bin/tmux', 'new-session')):
            self.patch(b, 'TMUX', [program])
            self.assertEqual(b.new_session('-s', 'demo'), '%1')
            self.assertEqual(run.call_args.args[0], first)
            self.assertEqual(run.call_args.args[-2:], ('-s', 'demo'))

    def test_missing_package_index_is_refreshed_once(self):
        replies = [SimpleNamespace(returncode=100, stderr=b'E: Unable to locate package tmux'),
                   SimpleNamespace(returncode=0, stderr=b''), SimpleNamespace(returncode=0, stderr=b'')]
        run = self.patch(b.subprocess, 'run', side_effect=replies)
        args = ['/usr/bin/apt-get', '-y', 'install', 'tmux']
        self.assertEqual(b.install_package(args).returncode, 0)
        self.assertEqual([c.args[0] for c in run.call_args_list], [args, args[:1] + ['update'], args])

    def test_tmux_errors_do_not_block_the_connection(self):
        self.patch(b, 'HAS_TMUX', True)
        self.patch(b, 'panes', side_effect=RuntimeError('protocol version mismatch'))
        self.patch(b.sys, 'stdin', SimpleNamespace(buffer=[]))
        emit = self.patch(b, 'emit')
        b.serve()
        hello = emit.call_args.args[0]
        self.assertTrue(hello['ready'])
        self.assertEqual((hello['panes'], hello['notice']), ([], 'protocol version mismatch'))

    def test_login_shell_lookup_ignores_banners_and_failures(self):
        run = self.patch(b.subprocess, 'run', return_value=SimpleNamespace(returncode=0, stdout=b'welcome\n/home/u/bin/codex\n'))
        self.assertEqual(b.login_which('codex'), '/home/u/bin/codex')
        run.return_value = SimpleNamespace(returncode=1, stdout=b'welcome\n')
        self.assertEqual(b.login_which('codex'), '')
        run.side_effect = OSError
        self.assertEqual(b.login_which('codex'), '')


if __name__ == '__main__':
    unittest.main()
