"""Older or unusual servers: old Python and tmux, no hard links, fresh package indexes."""
import ast
import base64
import hashlib
import io
import json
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

    def test_remote_file_changes_and_stale_deletion(self):
        def change(name, action, **kwargs):
            return b.rpc(dict(op='file-change',path=self.dir,name=name,action=action,**kwargs))
        def token(name):
            return next(row[3] for row in b.listing({'path':self.dir})['items'] if row[0]==name)
        for name in ('','..','.','../x','/tmp/example','a/b','a\n'):
            with self.assertRaises(ValueError): change(name,'file')
        name='草稿 1.md'
        change(name,'file')
        first=token(name)
        with self.assertRaises(ValueError): change(name,'file')
        with self.assertRaises(ValueError): change(name,'delete',entry=first)
        with self.assertRaises(ValueError): change(name,'delete',entry='stale',confirm=name)
        self.assertTrue(Path(self.dir,name).is_file())
        self.assertTrue(change(name,'delete',entry=first,confirm=name))
        change('data','folder')
        self.assertTrue(change('data','delete',entry=token('data'),confirm='data'))

    @unittest.skipUnless(os.name=='posix','Linux remote filesystem')
    def test_nonempty_delete_requires_confirmation_and_never_follows_links(self):
        root=Path(self.dir)
        keep=root/'keep'
        keep.mkdir()
        (keep/'sample').write_text('ok')
        for path in [root/'link',root/'nested']:
            if path.name=='link': path.symlink_to(keep)
            else:
                path.mkdir()
                (path/'inner').symlink_to(keep)
            query=dict(path=self.dir,name=path.name,action='delete',confirm=path.name,entry=b.entry_id(path.lstat()))
            if path.name=='nested':
                self.assertEqual(b.change_file(query),{'notEmpty':True})
                query['recursive']=True
            self.assertTrue(b.change_file(query))
            self.assertFalse(path.exists())
            self.assertEqual((keep/'sample').read_text(),'ok')

    def test_new_window_program_is_whitelisted(self):
        self.patch(b.shutil,'which',side_effect=lambda name,**kw:'/home/a b/'+name)
        self.assertEqual(b.launch_command('bash'),b.SHELL)
        for app in ('claude','codex'):
            self.assertEqual(b.launch_command(app),"exec '/home/a b/"+app+"'")
        with self.assertRaises(ValueError): b.launch_command('codex; other')

    def test_slash_input_is_literal_and_never_sent_to_a_shell(self):
        pane={'cmd':'codex','tty':'','id':'%4'}
        self.patch(b,'check',return_value=pane)
        send=self.patch(b,'send_bytes')
        b.edit_command({'before':'/mode','after':'/model'})
        send.assert_called_once_with('%4',b'l')
        b.edit_command({'before':'/model','after':'/mo'})
        self.assertEqual(send.call_args.args[1],b'\x7f'*3)
        for after in ('/exit\n','/run hello','other'):
            with self.assertRaises(ValueError): b.edit_command({'before':'','after':after})
        pane['cmd']='bash'
        with self.assertRaises(ValueError): b.edit_command({'before':'','after':'/'})
        self.assertEqual(send.call_count,2)

    def test_menu_keys_require_an_unchanged_agent_screen(self):
        pane={'cmd':'codex','id':'%1','tty':'','mode':False}
        self.patch(b,'check',return_value=pane)
        prompt='Run this?\n\n› 1. Yes\n  2. No'
        screen=['• Working (3s)\n\n\x1b[1mRun this?\x1b[0m  \n\n\x1b[7m› 1. Yes \x1b[0m\n  2. No\n\n\n']
        sent=[]
        def run(*args):
            if args[0]=='capture-pane':return screen[0]
            sent.append(args[3:])
        self.patch(b,'run',side_effect=run)
        type_keys=self.patch(b,'send_bytes')
        def send(key='Enter',count=1,**more):
            return b.rpc(dict(op='menu-key',pane='%1',token='t',tail=prompt,key=key,count=count,**more))
        self.assertTrue(send('Down',2))
        self.assertEqual(sent,[('Down','Down')])
        for key,count in [('Enter',2),('Escape',0),('C-c',1),('Down',41),('Up',True),('1',1)]:
            with self.assertRaises(ValueError): send(key,count)
        for text in ('line\nbreak','\x1b[A','x'*4001,7):
            with self.assertRaises(ValueError): send(text=text)
        with self.assertRaises(ValueError): b.rpc(dict(op='menu-key',pane='%1',tail=' ',key='Enter'))
        # A spinner above the prompt may move on. The prompt itself may not.
        screen[0]=screen[0].replace('3s','4s')
        self.assertTrue(send('Enter'))
        self.assertTrue(send(None,text='中文 note',erase=True))
        type_keys.assert_called_once_with('%1',b'\x15'+'中文 note'.encode())
        good=screen[0]
        for other in (good.replace('this','that'),good.replace('› 1. Yes','  1. Yes').replace('  2.','› 2.'),good+'\n• Done'):
            screen[0]=other
            self.assertFalse(send('Enter'))
        screen[0]=good
        pane['mode']=True
        self.assertFalse(send('Enter'))
        pane.update(mode=False,cmd='bash')
        self.assertFalse(send('Enter'))
        self.assertEqual(len(sent),2)

    def test_enter_waits_until_typed_text_no_longer_counts_as_a_paste(self):
        pane={'cmd':'codex','id':'%1','tty':'','mode':False}
        self.patch(b,'check',return_value=pane)
        self.patch(b,'send_bytes')
        self.patch(b,'run')
        clock=self.patch(b.time,'monotonic',return_value=100.0)
        sleep=self.patch(b.time,'sleep')
        b.rpc(dict(op='command',pane='%1',before='',after='/model'))
        clock.return_value=100.05
        b.rpc(dict(op='key',pane='%1',key='Down'))
        sleep.assert_not_called()
        b.rpc(dict(op='key',pane='%1',key='Enter',command='codex',token='t'))
        self.assertAlmostEqual(sleep.call_args.args[0],.13)
        b.rpc(dict(op='key',pane='%1',key='Enter',command='codex',token='t'))
        self.assertEqual(sleep.call_count,1)

    def test_codex_plan_tag_is_not_part_of_the_reply(self):
        def text(message,role='agent_message'):
            return b.chat_record(dict(type='event_msg',payload=dict(type=role,message=message)),'Codex','x')['text']
        self.assertEqual(text('<proposed_plan>\n# Plan\n1. Read\n</proposed_plan>'),'# Plan\n1. Read')
        self.assertEqual(text('Use `<proposed_plan>` here'),'Use `<proposed_plan>` here')
        self.assertIn('<proposed_plan>',text('<proposed_plan>\nx','user_message'))
    def test_compaction_keeps_claude_busy_across_spinner_frames(self):
        for glyph in '·✢✳✶✻✽✦✴✺◦⠹*':
            screen=glyph+' Compacting conversation… (1m 56s · ↓ 6.7k tokens)\n────────\n❯\n────────'
            self.assertEqual(b.task_signals('Claude',screen)[0],'busy')
        self.assertFalse(b.task_signals('Claude','* Compacting conversation…\n❯')[-1])

    def test_history_availability_survives_an_unchanged_snapshot(self):
        self.patch(b,'check',return_value=dict(id='%0',path='/',cmd='codex',mode=False,history=510))
        run=self.patch(b,'run',return_value='1 23 24\nlast response\n')
        result=b.snapshot(dict(lines=320))
        self.assertIn('-320',run.call_args.args)
        second=b.snapshot(dict(lines=820,tag=result['tag']))
        self.assertIn('-820',run.call_args.args)
        self.assertEqual(second['history'],510)
        self.assertNotIn('text',second)

    def test_transcript_paging_ignores_tools_duplicates_and_late_appends(self):
        log=io.BytesIO()
        for i in range(45):
            row=dict(type='event_msg',payload=dict(type='user_message' if i%2==0 else 'agent_message',message='测试 '+str(i)))
            log.write(json.dumps(row,ensure_ascii=False).encode()+b'\n')
            row['type']='response_item'
            log.write(json.dumps(row).encode()+b'\n')
        log.write(b'{"type":"event_msg","payload":{"type":"tool","message":"skip"}}\n{bad line\n')
        latest,pos=b.transcript_page(log,log.tell(),'Codex','session')
        self.assertEqual(sum(v['type']=='user' for v in latest),10)
        self.assertEqual(latest[0]['text'],'测试 26')
        self.assertEqual((latest[-1]['type'],latest[-1]['text']),('user','测试 44'))
        log.seek(0,2)
        log.write(b'{"type":"event_msg","payload":{"type":"agent_message","message":"new"}}\n')
        while pos:
            older,start=b.transcript_page(log,pos,'Codex','session')
            self.assertLess(start,pos)
            self.assertEqual(older[0]['type'],'user')
            latest=older+latest
            pos=start
        self.assertEqual([v['text'] for v in latest],['测试 '+str(i) for i in range(45)])
        ids=[int(v['id']) for v in latest]
        self.assertEqual(ids,sorted(set(ids)))

    def test_turns_group_multiple_replies_and_ignore_tool_results(self):
        def row(role,content):
            return json.dumps(dict(type=role,sessionId='s',message=dict(role=role,content=content))).encode()+b'\n'
        records=[]
        for i in range(13):
            records.append(row('user','continue'))
            for k in range(4):
                records.append(row('assistant',str((i,k))))
                records.append(row('user',[dict(type='tool_result',content='hidden')]))
        data=b''.join(records)
        log=io.BytesIO(data)
        latest,pos=b.transcript_page(log,len(data),'Claude','s')
        self.assertEqual(len(latest),50)
        self.assertEqual([item['text'] for item in latest[:2]],['continue','(3, 0)'])
        earlier,pos=b.transcript_page(log,pos,'Claude','s')
        self.assertEqual(pos,0)
        self.assertEqual(len(earlier),15)
        self.assertEqual(len(set(item['id'] for item in earlier+latest)),65)

    def test_page_defers_a_whole_turn_at_soft_limit_and_splits_only_at_hard_limit(self):
        def row(role,text):
            return json.dumps(dict(type='event_msg',payload=dict(type=role+'_message',message=text))).encode()+b'\n'
        self.patch(b,'TRANSCRIPT_CHARS',20)
        first=row('user','first')+row('agent','1234567890')+b'{bad}\n'+row('agent','abcdefghij')
        last=row('user','last')+row('agent','ok')
        log=io.BytesIO(first+last)
        stats={}
        items,pos=b.transcript_page(log,len(first+last),'Codex','s',stats=stats)
        self.assertEqual([item['text'] for item in items],['last','ok'])
        self.assertEqual(pos,len(first))
        self.assertEqual(stats['skipped'],0)
        items,pos=b.transcript_page(log,pos,'Codex','s',stats=stats)
        self.assertEqual([item['text'] for item in items],['first','1234567890','abcdefghij'])
        self.assertFalse(stats['partial'])
        self.assertEqual(stats['skipped'],1)
        self.assertEqual(pos,0)
        self.patch(b,'TRANSCRIPT_MAX_CHARS',17)
        items,pos=b.transcript_page(log,len(first),'Codex','s',stats=stats)
        self.assertTrue(stats['partial'])
        previous,head=b.transcript_page(log,pos,'Codex','s',stats=stats)
        self.assertEqual(head,0)
        self.assertFalse(stats['partial'])
        self.assertEqual([item['text'] for item in previous+items],['first','1234567890','abcdefghij'])

    def test_long_messages_survive_soft_page_boundaries(self):
        self.patch(b,'TRANSCRIPT_SCAN',1024)
        text='long '+('文字'*110000)
        def record(s):
            return json.dumps(dict(type='event_msg',payload=dict(type='agent_message',message=s)),ensure_ascii=False).encode()+b'\n'
        raw=record('older')+record(text)+record('after')+b'{malformed}\n'
        f=io.BytesIO(raw)
        stats={}
        page,end=b.transcript_page(f,len(raw),'Codex','x',stats=stats)
        self.assertEqual(stats['skipped'],1)
        self.assertEqual([item['text'] for item in page],['after'])
        page,end=b.transcript_page(f,end,'Codex','x')
        self.assertEqual([item['text'] for item in page],[text])
        page,end=b.transcript_page(f,end,'Codex','x')
        self.assertEqual([item['text'] for item in page],['older'])
        self.assertEqual(end,0)

    def test_codex_response_only_file_excludes_context_tools_and_private_blocks(self):
        def msg(role,text,part='input_text'):
            return dict(type='response_item',payload=dict(type='message',role=role,
                        content=[dict(type=part,text=text)]))
        def raw(items):return b''.join(json.dumps(item).encode()+b'\n' for item in items)
        responses=[msg('developer','not chat'), msg('user','<environment_context>private'),
                   msg('user','# AGENTS.md instructions'),msg('user','please help'),
                   msg('assistant','private','reasoning'),msg('assistant','reply','output_text')]
        buf=raw(responses)
        items,end=b.transcript_page(io.BytesIO(buf),len(buf),'Codex','x')
        self.assertEqual([v['text'] for v in items],['please help','reply'])
        # A visible event record is the canonical copy even if a companion
        # response is also present. Never deduplicate two real repeated turns.
        evt=dict(type='event_msg',payload=dict(type='agent_message',message='reply'))
        buf=raw([responses[-1],evt]*35)
        page,pos=b.transcript_page(io.BytesIO(buf),len(buf),'Codex','x')
        prev,pos=b.transcript_page(io.BytesIO(buf),pos,'Codex','x')
        self.assertEqual(len(page+prev),35)
        self.assertEqual(pos,0)
        # A companion record appended after an initial refresh is not a new turn.
        buf=raw([evt,responses[-1]])
        page,pos=b.transcript_page(io.BytesIO(buf),len(buf),'Codex','x',since=len(raw([evt])))
        self.assertEqual(page,[])
        self.assertEqual(pos,len(raw([evt])))

    def test_oversized_trace_skipped_once_leaves_earlier_and_later_messages_readable(self):
        self.patch(b,'TRANSCRIPT_SCAN',512)
        self.patch(b,'TRANSCRIPT_LINE',1024)
        def row(s):
            return json.dumps(dict(type='event_msg',payload=dict(type='user_message',message=s))).encode()+b'\n'
        raw=row('early')+row('x'*3800)+row('late')
        f=io.BytesIO(raw)
        pos=len(raw)
        skipped=0
        rows=[]
        while pos:
            stats={}
            page,prev=b.transcript_page(f,pos,'Codex','x',stats=stats)
            self.assertLess(prev,pos)
            rows=page+rows
            pos=prev
            skipped+=stats['skipped']
        self.assertEqual(skipped,1)
        self.assertEqual([r['text'] for r in rows],['early','late'])

    def test_claude_history_excludes_other_threads_and_non_chat_content(self):
        msg=dict(type='assistant',sessionId='demo',message=dict(role='assistant',content=[
            dict(type='thinking',thinking='no'),dict(type='tool_use',input='no'),dict(type='text',text='**reply**')]))
        self.assertEqual(b.chat_record(msg,'Claude','demo'),dict(type='reply',text='**reply**'))
        self.assertIsNone(b.chat_record(msg,'Claude','another'))
        self.assertIsNone(b.chat_record(dict(msg,isSidechain=True),'Claude','demo'))
        self.assertIsNone(b.chat_record(dict(msg,isMeta=True),'Claude','demo'))
        self.assertIsNone(b.chat_record(dict(type='user',sessionId='demo',message=dict(
            role='user',content=[dict(type='tool_result',content='ignore')])),'Claude','demo'))

    def test_pasted_text_reads_the_way_it_was_sent(self):
        def said(text):
            return b.chat_record(dict(type='user',sessionId='demo',message=dict(role='user',content=text)),'Claude','demo')['text']
        self.assertEqual(said('\n\n<pasted_content id="8f11">\n第一行\n\n第二行 <b>\n</pasted_content id="8f11">\n'),'第一行\n\n第二行 <b>')
        self.assertEqual(said('看这个\n\n<pasted_content id="8f11" path="/tmp/a b.txt">\nx\n</pasted_content id="8f11">\n\n 再改'),'看这个\n\nx\n\n 再改')
        self.assertEqual(said('标签 <pasted_content> 怎么用'),'标签 <pasted_content> 怎么用')

    def test_claude_log_reports_command_results_and_the_model_in_use(self):
        def said(text,**kw):
            return dict(type='user',sessionId='demo',message=dict(role='user',content='<local-command-stdout>%s</local-command-stdout>'%text),**kw)
        line='Set model to `Sonnet 5.6` for this session only with `high` effort'
        self.assertEqual(b.chat_record(said(line),'Claude','demo'),dict(type='result',text=line))
        self.assertEqual(b.chat_record(said('Set Auto-compact to \x1b[1moff\x1b[22m'),'Claude','demo')['text'],'Set Auto-compact to off')
        system=dict(type='system',subtype='local_command',sessionId='demo',content='<local-command-stdout>Session color set to: purple</local-command-stdout>')
        self.assertEqual(b.chat_record(system,'Claude','demo')['text'],'Session color set to: purple')
        for quiet in ('(no content)','','Kept model as `Opus 5.6`','Resume cancelled','Closed memory','Did not add a working directory.'):
            self.assertIsNone(b.chat_record(said(quiet),'Claude','demo'),quiet)
        self.assertIsNone(b.chat_record(said(line,isMeta=True),'Claude','demo'))
        self.assertIsNone(b.chat_record(dict(system,content='<command-name>/color</command-name>'),'Claude','demo'))
        def answer(name,effort=None):
            return dict(type='assistant',sessionId='demo',message=dict(role='assistant',model=name,content=[dict(type='text',text='ok')]),**(dict(effort=effort) if effort else {}))
        rows=[dict(type='user',sessionId='demo',message=dict(role='user',content='hi')),answer('claude-opus-5-6','medium'),answer('<synthetic>'),said(line)]
        data=[json.dumps(r).encode()+b'\n' for r in rows]
        with tempfile.TemporaryFile() as f:
            f.write(b''.join(data))
            stats={}
            page,_=b.transcript_page(f,f.tell(),'Claude','demo',stats=stats)
        self.assertEqual(stats['model'],dict(name='claude-opus-5-6',effort='medium',at=len(data[0])))
        self.assertEqual([r['type'] for r in page],['user','reply','reply','result'])
        self.assertGreater(int(page[-1]['id']),stats['model']['at'])

    @unittest.skipUnless(os.name=='posix','Linux foreground process only')
    def test_pid_record_and_session_identity_must_match(self):
        sid='01234567-89ab-4def-8123-0123456789ab'
        root=Path(self.dir)
        (root/'sessions').mkdir()
        folder=root/'projects'/'-tmp-dev'
        folder.mkdir(parents=True)
        meta=root/'sessions'/'348.json'
        entry=dict(pid=348,sessionId=sid,cwd='/tmp/dev')
        meta.write_text(json.dumps(entry))
        log=folder/(sid+'.jsonl')
        log.write_text(json.dumps(dict(sessionId=sid,type='user',message=dict(role='user',content='hello')))+'\n')
        self.patch(b,'check',return_value=dict(id='%2',cmd='claude',tty='/dev/pts/99'))
        self.patch(b,'agent_process',return_value=('/proc/348',[]))
        self.patch(b,'agent_home',return_value=str(root))
        data=b.rpc(dict(op='transcript',command='claude'))
        self.assertEqual(data['items'],[dict(id='0',type='user',text='hello')])
        self.assertTrue(b.transcript(dict(command='claude',source='wrong'))['changed'])
        meta.write_text(json.dumps(dict(entry,pid=347)))
        self.assertTrue(b.transcript(dict(command='claude'))['unavailable'])
        meta.write_text(json.dumps(entry))
        log.rename(root/'other')
        log.symlink_to(root/'other')
        self.assertTrue(b.transcript(dict(command='claude'))['unavailable'])

    @unittest.skipUnless(os.name=='posix','Linux remote filesystem')
    def test_codex_chooser_only_returns_current_project_then_validates_choice(self):
        import sqlite3
        root=Path(self.dir)
        (root/'sessions').mkdir()
        sid='01234567-89ab-4def-8123-0123456789ab'
        log=root/'sessions'/('rollout-2025-01-01T12-00-00-'+sid+'.jsonl')
        log.write_text(json.dumps(dict(type='event_msg',payload=dict(type='agent_message',message='answer'))))
        db=sqlite3.connect(str(root/'state_5.sqlite'))
        with db:
            db.execute('create table threads(id,rollout_path,title,updated_at,cwd,archived)')
            for title,cwd,archived in [('Test','/tmp',0),('Other','/data',0),('Archived','/tmp',1)]:
                db.execute('insert into threads values(?,?,?,?,?,?)',(sid,str(log),title,10,cwd,archived))
        db.close()
        self.patch(b,'check',return_value=dict(cmd='codex',tty='unused',path='/tmp'))
        self.patch(b,'agent_process',return_value=('/proc/350',[]))
        self.patch(b,'agent_home',return_value=str(root))
        self.patch(b,'conversation_file',return_value=None)
        with patch.object(b,'codex_project_threads') as lookup:
            self.assertEqual(b.transcript(dict(command='codex',auto=True)),dict(unavailable=True,reason='session'))
            lookup.assert_not_called()
        self.assertEqual(b.transcript(dict(command='codex')),dict(options=[dict(id=sid,title='Test',time=10)]))
        chosen=b.transcript(dict(command='codex',choice=sid))
        self.assertEqual(chosen['items'],[dict(id='0',type='reply',text='answer')])
        self.assertFalse(chosen['confirmed'])
        self.assertTrue(b.transcript(dict(command='codex',choice='wrong'))['changed'])

    @unittest.skipUnless(os.name=='posix','Linux remote filesystem')
    def test_live_poll_requires_active_file_and_does_not_rescan_unchanged_data(self):
        sid='01234567-89ab-4def-8123-0123456789ab'
        path=Path(self.dir,sid+'.jsonl')
        path.write_bytes(json.dumps(dict(sessionId=sid,type='user',message=dict(role='user',content='hello'))).encode())
        self.patch(b,'check',return_value=dict(cmd='claude',tty='unused',path=self.dir))
        self.patch(b,'agent_process',return_value=('/proc/11',[]))
        self.patch(b,'agent_home',return_value=self.dir)
        lookup=self.patch(b,'conversation_file',return_value=(str(path),sid))
        q=dict(command='claude',auto=True)
        data=b.transcript(q)
        self.assertTrue(data['confirmed'])
        live=dict(q,source=data['source'],since=data['fileEnd'])
        with patch.object(b,'transcript_end') as read_end, patch.object(b,'transcript_page') as scan:
            same=b.transcript(live)
            self.assertEqual(same['items'],[])
            self.assertEqual(same['cursor'],same['fileEnd'])
            self.assertEqual(same['fileEnd'],live['since'])
            self.assertTrue(b.transcript(dict(live,choice='a'+sid[1:]))['changed'])
            lookup.return_value=None
            self.assertTrue(b.transcript(dict(live,choice=sid))['unavailable'])
            lookup.return_value=(str(path),'b'+sid[1:])
            self.assertTrue(b.transcript(live)['changed'])
            read_end.assert_not_called()
            scan.assert_not_called()

    @unittest.skipUnless(os.name=='posix','Linux remote filesystem')
    def test_claude_can_find_the_same_id_after_cwd_change_and_offer_explicit_choices(self):
        sid='01234567-89ab-4def-8123-0123456789ab'
        root=Path(self.dir)
        (root/'sessions').mkdir()
        folder=root/'projects'/'-tmp-initial'
        folder.mkdir(parents=True)
        file=folder/(sid+'.jsonl')
        file.write_text(json.dumps(dict(type='assistant',sessionId=sid,message=dict(role='assistant',content='correct'))))
        pidfile=root/'sessions'/'11.json'
        pidfile.write_text(json.dumps(dict(pid=11,cwd='/tmp/changed',sessionId=sid)))
        pane=dict(cmd='claude',path='/tmp/changed',tty='/dev/pts/unused')
        self.patch(b,'check',return_value=pane)
        self.patch(b,'agent_process',return_value=('/proc/11',[]))
        self.patch(b,'agent_home',return_value=self.dir)
        q=dict(command='claude')
        self.assertEqual(b.transcript(q)['items'][0]['text'],'correct')
        pidfile.unlink()
        self.assertEqual(b.transcript(q)['reason'],'session')
        pane['path']='/tmp/initial'
        (folder/('c'+sid[1:]+'.jsonl')).symlink_to(file)
        (folder/'not-a-session.jsonl').write_text('not chat')
        options=b.transcript(q)['options']
        self.assertEqual([item['id'] for item in options],[sid])
        self.assertEqual(b.transcript(dict(q,choice=sid))['items'][0]['text'],'correct')
        self.assertTrue(b.transcript(dict(q,choice='c'+sid[1:]))['changed'])

    @unittest.skipUnless(os.name=='posix','Linux remote filesystem')
    def test_refresh_reads_complete_appends_only_and_keeps_stable_ids_on_resume(self):
        sid='01234567-89ab-4def-8123-0123456789ab'
        root=Path(self.dir)
        path=root/(sid+'.jsonl')
        def record(i):
            data=dict(type='user',sessionId=sid,message=dict(role='user',content='消息 '+str(i)))
            return json.dumps(data,ensure_ascii=False).encode()+b'\n'
        first=record(0)
        path.write_bytes(first+record(1)[:-6])
        self.patch(b,'check',return_value=dict(cmd='claude',tty='unused'))
        process=self.patch(b,'agent_process',return_value=('/proc/11',[]))
        self.patch(b,'agent_home',return_value=self.dir)
        self.patch(b,'conversation_file',return_value=(str(path),sid))
        q=dict(command='claude')
        data=b.transcript(q)
        self.assertEqual(data['fileEnd'],len(first))
        self.assertTrue(data['pending'])
        self.assertEqual(data['skipped'],0)
        process.return_value=('/proc/12',[])
        with path.open('ab') as f:
            f.write(record(1)[-6:])
            for i in range(2,68):f.write(record(i))
        update=dict(q,source=data['source'],since=data['fileEnd'])
        page=b.transcript(update)
        limit=page['fileEnd']
        rows=page['items']
        with path.open('ab') as f:f.write(record(68))
        while page['cursor']!=update['since']:
            page=b.transcript(dict(update,cursor=page['cursor']))
            rows=page['items']+rows
        self.assertEqual([item['text'] for item in rows],['消息 '+str(i) for i in range(1,68)])
        self.assertEqual(len(set(item['id'] for item in rows)),67)
        self.assertEqual(b.transcript(dict(update,since=limit))['items'][0]['text'],'消息 68')
        self.assertTrue(b.transcript(dict(update,since=limit,cursor=0))['changed'])
        self.assertTrue(b.transcript(dict(update,source='stale'))['changed'])
        path.rename(root/'previous')
        path.write_bytes(first+record(1))
        self.assertTrue(b.transcript(update)['changed'])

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
