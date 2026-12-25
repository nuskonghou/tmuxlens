"""Exercise the remote setup protocol without starting a package manager or SSH."""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src' / 'remote'))
import bridge as b


class SetupTests(unittest.TestCase):
    def setUp(self):
        self.system = {'apt-get'}
        self.installed = False
        b.setup_offer = None
        b.HAS_TMUX = False
        fake = patch.object(b.shutil, 'which', side_effect=self.which)
        fake.start()
        self.addCleanup(fake.stop)
        uid = patch.object(b.os, 'geteuid', create=True, return_value=0)
        self.uid = uid.start()
        self.addCleanup(uid.stop)
        for name, value in (('system', 'Linux'), ('machine', 'x86_64')):
            fact = patch.object(b.platform, name, return_value=value)
            fact.start()
            self.addCleanup(fact.stop)
        proc = patch.object(b.subprocess, 'run', side_effect=AssertionError('Unexpected execution'))
        self.run = proc.start()
        self.addCleanup(proc.stop)

    def which(self, cmd, path=None):
        if cmd == 'tmux':
            return '/usr/bin/tmux' if self.installed else None
        self.assertEqual(path, b.SYSTEM_PATH)
        if cmd in self.system:
            return '/usr/bin/' + cmd

    def agree(self):
        return dict(op='tmux-install', confirmed=True, ticket=b.offer_install()['ticket'])

    def test_connect_and_recheck_do_not_install(self):
        with patch.object(b.sys, 'stdin', SimpleNamespace(buffer=[])), patch.object(b, 'emit') as emit:
            b.serve()
            offer = emit.call_args.args[0]['setup']
        self.assertIn('/usr/bin/apt-get', offer['command'])
        state = b.setup_tmux(dict(op='tmux-check'))
        self.assertFalse(state['tmux'])
        self.assertNotEqual(offer['ticket'], state['setup']['ticket'])
        self.run.assert_not_called()

    def test_already_installed(self):
        b.HAS_TMUX = self.installed = True
        with patch.object(b.sys, 'stdin', SimpleNamespace(buffer=[])), patch.object(b,'panes',return_value=[]), patch.object(b,'emit') as emit:
            b.serve()
        self.assertTrue(emit.call_args.args[0]['tmux'])
        self.assertIsNone(emit.call_args.args[0]['setup'])
        self.run.assert_not_called()

    def test_requires_confirmation_and_fresh_ticket(self):
        q = self.agree()
        for extra in ({'confirmed':False},{'confirmed':'true'},{'ticket':'old'}):
            with self.assertRaises(ValueError):
                b.setup_tmux(dict(q,**extra))
        self.run.assert_not_called()

    def test_approved_install_rechecks_and_returns_panes(self):
        def install(args,**opts):
            self.assertEqual(args, ['/usr/bin/apt-get','-y','--no-remove','--no-install-recommends','install','tmux'])
            self.assertEqual(opts['stdin'], b.subprocess.DEVNULL)
            self.assertFalse(opts.get('shell'))
            self.installed=True
            return SimpleNamespace(returncode=0, stderr=b'')
        self.run.side_effect=install
        q=dict(self.agree(),command='ignored')
        with patch.object(b,'panes',return_value=[{'id':'%1'}]):
            result=b.setup_tmux(q)
        self.assertEqual(result,dict(tmux=True,panes=[{'id':'%1'}]))
        self.assertTrue(b.HAS_TMUX)
        with self.assertRaises(ValueError):
            b.setup_tmux(q)
        self.run.assert_called_once()

    def test_external_install_is_detected_without_second_install(self):
        q=self.agree()
        self.installed=True
        with patch.object(b,'panes',return_value=[]):
            self.assertTrue(b.setup_tmux(q)['tmux'])
            self.assertTrue(b.setup_tmux(dict(op='tmux-check'))['tmux'])
        self.run.assert_not_called()

    def test_command_change_requires_new_consent(self):
        q=self.agree()
        self.system={'dnf'}
        result=b.setup_tmux(q)
        self.assertIn('dnf',result['setup']['command'])
        self.assertNotEqual(q['ticket'],result['setup']['ticket'])
        self.run.assert_not_called()

    def test_denied_launch_error_or_missing_binary_never_claim_success(self):
        for response in (SimpleNamespace(returncode=1,stderr=b'sensitive detail'),
                         OSError('missing installer'), SimpleNamespace(returncode=0,stderr=b'')):
            self.run.side_effect=[response]
            result=b.setup_tmux(self.agree())
            self.assertFalse(result['tmux'])
            self.assertTrue(result['message'])
            self.assertNotIn('sensitive detail',result['message'])

    def test_root_gets_the_system_package(self):
        for manager in ('apt-get','dnf','yum','zypper','apk','pacman'):
            self.system={manager}
            self.assertEqual(b.package_command()[0],'/usr/bin/'+manager)
            self.assertEqual(b.package_command()[-1],'tmux')
            self.assertFalse(b.offer_install()['download'])
        self.run.assert_not_called()

    def test_other_accounts_get_the_official_build_and_never_sudo(self):
        self.uid.return_value=1001
        self.system={'sudo','apt-get'}
        offer=b.offer_install()
        self.assertEqual((offer['command'],offer['download']),('','v3.8a/tmux-3.8a-linux-x86_64.tar.gz'))
        with patch.object(b,'install_build',side_effect=lambda data:setattr(self,'installed',True)) as install, patch.object(b,'panes',return_value=[]):
            self.assertTrue(b.setup_tmux(dict(op='tmux-install',confirmed=True,ticket=offer['ticket'],data='AA=='))['tmux'])
        install.assert_called_once_with('AA==')
        self.run.assert_not_called()

    def test_a_failed_package_falls_back_to_the_official_build(self):
        self.run.side_effect=[SimpleNamespace(returncode=1,stderr=b'no network')]
        result=b.setup_tmux(self.agree())
        self.assertFalse(result['tmux'])
        self.assertTrue(result['message'])
        self.assertTrue(result['setup']['download'])

    def test_unknown_systems_get_no_offer(self):
        self.uid.return_value=1001
        for name,value in (('machine','riscv64'),('system','Darwin')):
            with patch.object(b.platform,name,return_value=value):
                self.assertIsNone(b.offer_install())

    def test_background_requests_are_serialized(self):
        with b.SETUP_GATE, self.assertRaises(ValueError):
            b.schedule_setup(self.agree())
        self.run.assert_not_called()


if __name__=='__main__':
    unittest.main()
