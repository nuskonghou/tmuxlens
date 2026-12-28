"""Ephemeral bridge: loaded from the app over the existing SSH connection."""
import base64
import gzip
import hashlib
import io
import json
import os
import platform
import re
import shlex
import shutil
import signal
import stat
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import uuid

# Without -u, tmux replaces the tabs between fields on servers that lack a UTF-8 locale.
TMUX = ['tmux', '-u', '-L', 'default']
FIELDS = ['pid', 'pane_id', 'pane_pid', 'session_name', 'window_index', 'pane_index',
          'pane_current_command', 'session_attached', 'window_active', 'pane_active',
          'pane_dead', 'pane_in_mode', 'pane_tty', 'session_id', 'pane_current_path']
FORMAT = '\t'.join('#{' + key + '}' for key in FIELDS)
# tmux 3.2 has session input/attach times, but window_activity also advances
# on unattended output. Only fetch recency for the sidebar, not on every key.
LIST_FORMAT = '#{session_activity}\t#{session_last_attached}\t#{session_created}\t#{window_name}\t' + FORMAT
HOME = os.path.expanduser('~')
MACHINE = platform.node()
KEYS = {'Enter', 'Escape', 'Tab', 'Up', 'Down', 'Left', 'Right', 'BSpace', 'C-c', 'C-u', 'Space'}
CHUNK = 192 * 1024
uploads = {}
downloads = {}

output_lock = threading.Lock()

def tr(zh, en):
    """Localize UI messages only. Leave command output and task signals intact."""
    return en if globals().get('TMUXLENS_EN') else zh

def emit(obj):
    with output_lock:
        print(json.dumps(obj, ensure_ascii=True, separators=(',', ':')), flush=True)

def run(*args, data=None):
    result = subprocess.run(TMUX + list(args), input=data if data is not None else b'',
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10)
    if result.returncode:
        raise RuntimeError(result.stderr.decode('utf8','replace').strip()[:400] or tr('tmux 操作失败','The tmux command failed.'))
    return result.stdout.decode('utf8','replace')

def user_shell():
    name = os.environ.get('SHELL') or 'sh'
    return name if os.path.basename(name) in ('bash','zsh','fish') else shutil.which('bash') or 'sh'

def login_which(name):
    """Look where an interactive login would. nvm, conda and modules often set PATH in .bashrc."""
    try:
        found = subprocess.run([user_shell(),'-lic','command -v '+name],stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,
                               stderr=subprocess.DEVNULL,timeout=8,start_new_session=True)
    except (OSError,subprocess.TimeoutExpired):
        return ''
    lines = found.stdout.decode('utf8','replace').split('\n') if found.returncode==0 else []
    return next((s.strip() for s in reversed(lines) if s.strip()),'')

# Minimal systems such as Alpine have no bash.
SHELL = 'bash' if shutil.which('bash') else 'sh'

def agent(command, tty):
    name = command.lower()
    if 'claude' in name: return 'Claude'
    if 'codex' in name: return 'Codex'
    if name in ('node', 'nodejs', 'env') or re.match(r'^\d+\.\d+\.', name):
        # Read only the foreground program name and its entry point, never log arguments.
        try:
            fd = os.open(tty, os.O_RDONLY | os.O_NOCTTY | os.O_NONBLOCK)
            try:
                pid = os.tcgetpgrp(fd)
            finally:
                os.close(fd)
            with open('/proc/%d/cmdline' % pid, 'rb') as f:
                words = f.read(512).split(b'\0')[:2]
            for word in words:
                if b'codex' in word.lower(): return 'Codex'
                if b'claude' in word.lower(): return 'Claude'
        except OSError:
            pass
        # Node-based CLIs often run in a foreground process group owned by a shell.
        info = subprocess.run(['ps', '-t', tty, '-o', 'comm='], stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=3)
        commands = info.stdout.lower()
        if b'codex' in commands: return 'Codex'
        if b'claude' in commands: return 'Claude'
    return ''

def parse_pane(line):
    fields = line.split('\t',len(FIELDS)-1)
    if len(fields) != len(FIELDS): return None
    server, pid, process, session, win, index, command, attached, active, front, dead, mode, tty, sid, cwd = fields
    if dead == '1' or not re.fullmatch(r'%[0-9]+',pid): return None
    return dict(id=pid, token=':'.join([MACHINE,server,pid,process]), session=session, window=win,
                index=index, cmd=command, selected=(active == '1' and front == '1'),
                attached=attached != '0', mode=mode == '1', path=cwd or HOME, tty=tty, sid=sid)

def panes():
    if not HAS_TMUX:return []
    try:
        lines = run('list-panes','-a','-F',LIST_FORMAT).splitlines()
    except RuntimeError as e:
        if any(s in str(e) for s in ('no server running','no sessions','No such file or directory','Connection refused')):
            return []
        raise
    result = []
    kinds = {}
    for line in lines:
        data = line.split('\t',4)
        if len(data) != 5: continue
        p = parse_pane(data[4])
        if not p: continue
        p['windowName']=data[3]
        p['lastActivity'] = max((int(t) for t in data[:3] if re.fullmatch(r'[0-9]{1,12}',t)),default=0)
        tty = p.pop('tty')
        if p['id'] not in kinds:
            kinds[p['id']] = agent(p['cmd'],tty)
        p['agent'] = kinds[p['id']]
        result.append(p)
    return result

def check(req, writing=False, history=False):
    pid = req['pane']
    if not re.fullmatch(r'%\d+',pid): raise ValueError(tr('窗格标识无效','Invalid pane ID.'))
    fmt = '#{history_size}\t#{alternate_on}\t'+FORMAT if history else FORMAT
    line = run('display-message','-p','-t',pid,fmt).rstrip('\n')
    if history:
        count,_,line=line.partition('\t')
        alternate,_,line=line.partition('\t')
    current = parse_pane(line)
    if not current or current['token'] != req['token']:
        raise ValueError(tr('原窗格已结束或节点有变化，请刷新列表后重新选择。','The pane closed or the host changed. Refresh the list and select the pane again.'))
    if history:
        current['history']=int(count) if count.isdigit() else None
        current['alternate']=alternate=='1'
    if writing:
        if current['mode']: raise ValueError(tr('窗格正处于 tmux 复制模式，请先在原终端退出该模式。','This pane is in tmux copy mode. Exit copy mode in the terminal first.'))
        if current['cmd'] != req['command']:
            raise ValueError(tr('窗格中的程序已切换，请核对目标后再发送。','The program in this pane changed. Check the target before sending.'))
    return current

screen_format = '#{pid}:#{pane_id}:#{pane_pid}\t' + '\t'.join('#{' + key + '}' for key in (
    'pane_width','pane_height','cursor_x','cursor_y','cursor_flag','alternate_on',
    'keypad_cursor_flag','pane_in_mode','history_size','mouse_any_flag','mouse_sgr_flag',
    'pane_current_command','pane_current_path'))

def terminal_info(q,line=None):
    if line is None:line=run('display-message','-p','-t',q['pane'],screen_format).rstrip('\n')
    fields=line.split('\t',13)
    if MACHINE+':'+fields[0]!=q['token']:
        raise ValueError(tr('原终端已经结束。','The terminal session ended.'))
    w,h,x,y,visible,alternate,appkeys,mode=map(int,fields[1:9])
    history=int(fields[9]) if fields[9].isdigit() and not alternate else 0
    mouse=bool(alternate and fields[10]=='1' and fields[11]=='1')
    return dict(w=w,h=h,x=x,y=y,visible=visible,alternate=alternate,appkeys=appkeys,
                mode=mode,mouse=mouse,history=history,cmd=fields[12],path=fields[13])

def terminal_lines(text):
    # Keep whole rows. In particular never cut through a color escape or count
    # a clipped first line twice when the preceding page is requested.
    if text.endswith('\n'):text=text[:-1]
    if len(text)>700000:
        edge=text.find('\n',len(text)-700000)
        text=text[edge+1:] if edge>=0 else text[-700000:]
    return text.split('\n')

TERMINAL_PAGE_ROWS = 200

def with_rows(pane,fmt,*span):
    # Ask for the state and the rows in one tmux command. Output that arrives
    # between two commands would leave the history count behind the rows.
    line,_,text=run('display-message','-p','-t',pane,fmt,';','capture-pane','-ep',*span,'-t',pane).partition('\n')
    return line,text

def scrollback(q):
    # Only read the pane already being mirrored. "before" counts history rows
    # above the first displayed line, so new output need not shift page edges.
    observer=observers.get(window(q))
    if not observer or observer.request['stream']!=q.get('stream'):return {'changed':True}
    before=q.get('before')
    if type(before)!=int or before<=0:raise ValueError('Invalid scrollback offset')
    p=check(observer.request,history=True)
    history=p['history']
    count=min(TERMINAL_PAGE_ROWS,before)
    for attempt in range(6):
        if p['alternate'] or not history or before>=history:return {'changed':True}
        distance=history-before
        # Verify a few shared rows in the client before prepending. tmux can drop
        # old history, clear it or reflow it when another client resizes the pane.
        overlap=min(4,distance)
        size,text=with_rows(p['id'],'#{history_size}','-S',str(-distance-count),'-E',str(-distance+overlap-1))
        if size==str(history):break
        # New output moved these rows. Read them again from their new place.
        history=int(size) if size.isdigit() else 0
    else:return {'changed':True}
    lines=terminal_lines(text)
    if len(lines)<=overlap:return {'changed':True}
    return dict(lines=lines[:-overlap],anchor=lines[-overlap:],before=before-len(lines)+overlap)

class TerminalView:
    """Observe one pane without attaching a tmux client or changing its size."""
    def __init__(self,q):
        self.request=q
        self.wake=threading.Event()
        self.stopped=False
        self.worker=threading.Thread(target=self.stream,daemon=True)
        self.worker.start()

    def stop(self):
        self.stopped=True
        self.wake.set()
        self.worker.join(timeout=1)

    def stream(self):
        q=self.request
        last=None
        last_lines=[]
        last_before=0
        busy=0
        interactive=False
        count=TERMINAL_PAGE_ROWS
        try:
            while not self.stopped:
                line,text=with_rows(q['pane'],screen_format,'-S','-'+str(count))
                info=terminal_info(q,line)
                wanted = 0 if info['alternate'] else TERMINAL_PAGE_ROWS
                if wanted!=count:
                    # A full-screen program started or ended. It has no history of its own.
                    count=wanted
                    continue
                if self.stopped: break
                if (info,text)!=last:
                    lines=terminal_lines(text)
                    before=max(0,info['history']-max(0,len(lines)-info['h']))
                    # Once the live window fills, scrolling one line drops the
                    # oldest row. Reuse the unchanged suffix across that shift.
                    drop=min(len(last_lines),max(0,before-last_before))
                    common=0
                    for old,new in zip(last_lines[drop:],lines):
                        if old!=new: break
                        common+=1
                    # Keep the packet header first for clients with a prefix fast path.
                    emit(dict(id=window(q),stream=q['stream'],**info,
                              before=before,drop=drop,keep=common,lines=lines[common:]))
                    last_lines=lines
                    last_before=before
                    last=(info,text)
                    busy=5
                # A wheel event or key can wake us just before the application
                # redraws. Check again promptly, without raising the idle rate.
                interactive=self.wake.wait(.035 if interactive else .095 if busy else .45)
                self.wake.clear()
                busy=max(0,busy-1)
        except (BrokenPipeError,EOFError):
            return
        except Exception as exc:
            if not self.stopped: emit(dict(id=window(q),stream=q['stream'],error=str(exc)[:240]))

# Several app windows can share this connection. Each request id ends in the number of
# the window that sent it. That number alone is the id of anything sent unasked.
WINDOWS = 64
observers = {}
monitors = {}

def window(q):
    return q.get('id',0)%WINDOWS

def stop_view(key=0):
    observer=observers.pop(key,None)
    if observer: observer.stop()

def leave(key):
    """A window closed or no longer uses this server, while others still do."""
    stop_view(key)
    if key in monitors: monitors.pop(key).stop()
    for k in [k for k,state in uploads.items() if state['window']==key]: cancel(k)
    return True

HEX_KEYS = True

def send_bytes(pane, data):
    global HEX_KEYS
    if HEX_KEYS:
        try:
            run('send-keys','-t',pane,'-H',*(format(b,'02x') for b in data))
            return
        except RuntimeError as e:
            # tmux before 3.0 rejects -H and prints its usage without sending anything.
            if not re.search(r'usage:|(?:unknown|invalid|illegal) option',str(e)): raise
            HEX_KEYS = False
    name = 'tmuxlens-'+uuid.uuid4().hex
    run('load-buffer','-b',name,'-',';','paste-buffer','-d','-r','-b',name,'-t',pane,data=data)

def terminal_wheel(q):
    # Recheck the receiving program. Never send a stale mouse report to a
    # shell after the full-screen program has exited or disabled its mouse.
    observer=observers.get(window(q))
    if not observer or observer.request['stream']!=q.get('stream'):return False
    pane=observer.request
    info=terminal_info(pane)
    if not info['mouse'] or info['mode'] or info['cmd']!=q.get('command'):return False
    x,y,up=q.get('x'),q.get('y'),q.get('up')
    if type(x)!=int or type(y)!=int or type(up)!=bool or not (1<=x<=info['w'] and 1<=y<=info['h']):return False
    count=q.get('count',1)
    if type(count)!=int or not 1<=count<=12:return False
    send_bytes(pane['pane'],(b'\x1b[<%d;%d;%dM'%(64 if up else 65,x,y))*count)
    observer.wake.set()
    return True

def terminal_input(q):
    p=check(q)
    if p['mode']: raise ValueError(tr('请先退出 tmux 复制模式。','Exit tmux copy mode first.'))
    data=q['data'].encode('utf8')
    if not 0<len(data)<=65536: raise ValueError(tr('每次粘贴请控制在 64 KB 以内。','Paste up to 64 KB at a time.'))
    # Keys are literal UTF-8 bytes, including terminal escape sequences.
    for i in range(0,len(data),4096):
        send_bytes(p['id'],data[i:i+4096])
    for observer in list(observers.values()):
        if observer.request['token']==q['token']: observer.wake.set()
    return True

def new_session(*args):
    # The official static build starts panes with TERM=screen and 8 colors. Keep any other choice.
    own=TMUX[0]==os.path.join(HOME,'.local','bin','tmux')
    colors=('if-shell','-F','#{==:#{default-terminal},screen}','set -g default-terminal screen-256color',';') if own else ()
    return run(*colors,'new-session','-d','-P','-F','#{pane_id}',*args).strip()

def shell_words(words):
    return ' '.join(shlex.quote(word) for word in words)

def agent_command(launch,*args):
    program=shutil.which(launch) or shutil.which(launch,path=os.path.join(HOME,'.local','bin'))
    if program: return [program,*args]
    return [user_shell(),'-lic',shell_words([launch,*args])] if login_which(launch) else None

def launch_command(launch,first=None):
    """Start a program in a pane. An agent can get its model, effort and first message right away."""
    if launch=='bash': return SHELL
    if launch not in ('codex','claude'): raise ValueError(tr('无效程序','Invalid program.'))
    args=[]
    if first:
        model,effort=first.get('model') or '',first.get('effort') or ''
        if not re.fullmatch(r'(?:[A-Za-z0-9][\w.:/\[\]-]{0,99})?',model) or not re.fullmatch(r'[a-z]{0,20}',effort):
            raise ValueError(tr('无效的模型或推理强度。','Invalid model or reasoning effort.'))
        if model: args+=['--model',model]
        # Codex has no flag of its own for the effort.
        if effort: args+=['--effort',effort] if launch=='claude' else ['-c','model_reasoning_effort="'+effort+'"']
        args.append(first['text'])
    startup=agent_command(launch,*args)
    if not startup:
        raise ValueError(tr('这台服务器上还没有安装 '+launch+'。请先新建 Shell，在里面安装并登录。',launch+' is not installed on this server. Start a shell, then install it and sign in there.'))
    return 'exec '+shell_words(startup)

def add_shell(q):
    launch=q.get('launch','bash')
    command=launch_command(launch,q.get('first'))
    if q.get('pane'):
        p=check(q)
        sid=q['sid']
        if not re.fullmatch(r'\$\d+',sid): raise ValueError(tr('会话标识已失效。','This session ID is no longer valid.'))
        sources=run('list-panes','-s','-t',sid,'-F','#{pane_id}').splitlines()
        if p['id'] not in sources: raise ValueError(tr('窗格已经移动，请刷新后重试。','The pane moved. Refresh and try again.'))
        pid=run('new-window','-d','-P','-F','#{pane_id}','-t',sid+':','-c',resolve(q.get('path') or p['path']),command).strip()
    else:
        name='tmuxlens-'+uuid.uuid4().hex[:6]
        pid=new_session('-s',name,'-c',HOME,'-x','110','-y','30',command)
    created=parse_pane(run('display-message','-p','-t',pid,FORMAT).rstrip('\n'))
    if not created:raise ValueError(tr('终端启动失败，请刷新会话列表。','Could not start the terminal. Refresh the session list.'))
    created.pop('tty')
    created['agent']={'codex':'Codex','claude':'Claude'}.get(launch,'')
    if q.get('pane'):
        created['sid']=sid
        created['session']=q['session']
    return created

def snapshot(q,p=None):
    if p is None:p=check(q,history=True)
    limit = min(max(int(q.get('lines',250)), 30), 16000)
    state,rows = with_rows(p['id'],'#{cursor_flag} #{cursor_y} #{pane_height}','-J','-S','-'+str(limit))
    text = rows.rstrip('\n')
    blank=len(rows)-len(text)
    clipped=len(text)>850000
    if clipped: text = text[-850000:]
    # The line of the text that holds the cursor, or None while it is hidden.
    shown,y,height=map(int,state.split())
    cursor=text.count('\n')+blank-height+y if shown else None
    digest = hashlib.sha256((str(cursor)+'\n'+text).encode('utf8')).hexdigest()
    result = dict(tag=digest,path=p['path'],command=p['cmd'],mode=p['mode'],
                  history=p['history'],clipped=clipped,cursor=cursor)
    if digest != q.get('tag'): result['text'] = text
    return result

# A full-screen client can redraw the same few rows indefinitely. Only follow
# a conversation linked to the foreground agent, never the newest project file.
SESSION_ID = re.compile(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}')
ROLLOUT = re.compile(r'rollout-[0-9T:-]+-('+SESSION_ID.pattern+r')\.jsonl')

def agent_process(p,kind):
    # tcgetpgrp() on another session's terminal can fail with ENOTTY.
    result=subprocess.run(['ps','-t',p['tty'],'-o','pid=,pgid=,tpgid=,comm='],
                          stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=4)
    found=[]
    for line in result.stdout.decode('utf8','replace').splitlines():
        fields=line.split(None,3)
        if len(fields)!=4 or not fields[0].isdigit() or fields[1]!=fields[2]:continue
        proc='/proc/'+fields[0]
        try:
            if os.stat(proc).st_uid!=os.geteuid():continue
            with open(proc+'/cmdline','rb') as f: args=f.read(8192).decode('utf8','replace').split('\0')
            name=os.path.basename(args[0]).lower()
            if kind.lower() not in (fields[3].lower(),name):
                if name not in ('node','nodejs') or len(args)<2 or kind.lower() not in os.path.basename(args[1]).lower():continue
            found.append((proc,args))
        except OSError:continue
    # Prefer the binary over a node launcher in the same foreground group.
    native=[item for item in found if os.path.basename(item[1][0]).lower()==kind.lower()]
    matches=native or found
    return matches[0] if len(matches)==1 else (None,None)

def agent_home(proc,kind):
    key,folder=('CODEX_HOME','.codex') if kind=='Codex' else ('CLAUDE_CONFIG_DIR','.claude')
    with open(proc+'/environ','rb') as f:
        for part in f.read(1024*1024).split(b'\0'):
            if part.startswith((key+'=').encode()):
                value=os.fsdecode(part.split(b'=',1)[1])
                return value if os.path.isabs(value) else None
    return os.path.join(HOME,folder)

def owned_file(path):
    info=os.lstat(path)
    return stat.S_ISREG(info.st_mode) and info.st_uid==os.geteuid()

def codex_project_threads(home,cwd,choice=None):
    # Some CLI builds do not keep an open rollout. Offer a small list from
    # the current directory only. No transcript is read until the user picks.
    try:
        import sqlite3
        from pathlib import Path
    except ImportError:return []
    indexes=[(int(m.group(1)),name) for name in os.listdir(home)
             for m in [re.fullmatch(r'state_(\d+)\.sqlite',name)] if m]
    if not indexes:return []
    root=os.path.realpath(os.path.join(home,'sessions'))+os.sep
    db=os.path.join(home,max(indexes)[1])
    if not owned_file(db):return []
    try:
        # An active index may have new sessions only in its WAL. Let SQLite
        # read an existing WAL, but never create a journal for an idle index.
        try:live=owned_file(db+'-wal') and owned_file(db+'-shm')
        except OSError:live=False
        uri=Path(db).as_uri()+('?mode=ro' if live else '?mode=ro&immutable=1')
        conn=sqlite3.connect(uri,uri=True,timeout=0.3)
        try:
            query=('SELECT id,rollout_path,substr(title,1,90),updated_at FROM threads '
                   'WHERE cwd=? AND archived=0')
            # A previously selected thread can use the primary key. Never
            # re-sort the whole project on every incremental update.
            if choice:rows=conn.execute(query+' AND id=? LIMIT 1',(cwd,choice)).fetchall()
            else:rows=conn.execute(query+' ORDER BY updated_at DESC LIMIT 32',(cwd,)).fetchall()
        finally:conn.close()
    except sqlite3.Error:return []
    choices=[]
    for sid,path,title,when in rows:
        if not isinstance(sid,str) or not isinstance(path,str) or not isinstance(when,(float,int)):continue
        match=ROLLOUT.fullmatch(os.path.basename(path))
        if not os.path.isabs(path) or not match or match.group(1)!=sid or not os.path.realpath(path).startswith(root):continue
        try:
            if not owned_file(path):continue
        except OSError:continue
        choices.append((dict(id=sid,title=' '.join(str(title or '').split()),time=when),path))
    return choices

def claude_folder(home,cwd):
    return os.path.join(home,'projects',re.sub('[^a-zA-Z0-9]','-',cwd))

def claude_project_threads(home,cwd,choice=None):
    # Do not open any conversation to infer its title. The directory, date and
    # short session ID suffice for explicit selection, even with a missing PID file.
    folder=claude_folder(home,cwd)
    if os.path.islink(folder) or not os.path.isdir(folder):return []
    if choice:
        if not SESSION_ID.fullmatch(choice):return []
        path=os.path.join(folder,choice+'.jsonl')
        try:info=os.lstat(path)
        except OSError:return []
        if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.geteuid():return []
        return [(dict(id=choice,title='',time=int(info.st_mtime)),path)]
    result=[]
    with os.scandir(folder) as files:
        for file in files:
            sid,ext=os.path.splitext(file.name)
            if ext!='.jsonl' or not SESSION_ID.fullmatch(sid):continue
            try:
                if not owned_file(file.path):continue
                updated=int(file.stat(follow_symlinks=False).st_mtime)
            except OSError:continue
            result.append((dict(id=sid,title='',time=updated),file.path))
    return sorted(result,key=lambda row:row[0]['time'],reverse=True)[:32]

def claude_log(home,sid,cwd):
    root=os.path.join(home,'projects')
    folder=claude_folder(home,cwd)
    path=os.path.join(folder,sid+'.jsonl')
    if not os.path.islink(folder) and os.path.lexists(path):return path
    # Claude can change its cwd after startup. Only search for the exact ID
    # reported by its PID file, never the most recent transcript in a project.
    found=None
    with os.scandir(root) as projects:
        for index,project in enumerate(projects):
            if index>=256:return None
            if not project.is_dir(follow_symlinks=False):continue
            candidate=os.path.join(project.path,sid+'.jsonl')
            if not os.path.isfile(candidate):continue
            if found:return None
            found=candidate
    return found

def conversation_file(proc,args,kind,home):
    if kind=='Claude':
        pid=os.path.basename(proc)
        meta=os.path.join(home,'sessions',pid+'.json')
        if not owned_file(meta):return
        with open(meta,'rb') as f: data=json.loads(f.read(65536))
        if not isinstance(data,dict) or str(data.get('pid'))!=pid:return
        sid,cwd=data.get('sessionId'),data.get('cwd')
        if not isinstance(sid,str) or not SESSION_ID.fullmatch(sid) or not isinstance(cwd,str) or not os.path.isabs(cwd):return
        root=os.path.join(home,'projects')
        path=claude_log(home,sid,cwd)
        if not path:return
    else:
        root=os.path.join(home,'sessions')
        opened=set()
        for fd in os.listdir(proc+'/fd'):
            try: target=os.readlink(proc+'/fd/'+fd)
            except OSError:continue
            if ROLLOUT.fullmatch(os.path.basename(target)) and target.startswith(os.path.realpath(root)+os.sep):
                opened.add(target)
        if len(opened)==1:
            path=opened.pop()
            sid=ROLLOUT.fullmatch(os.path.basename(path)).group(1)
        elif not opened and 'resume' in args:
            # Resumed Codex threads may close the rollout between writes.
            ids=[s for s in args[args.index('resume')+1:] if SESSION_ID.fullmatch(s)]
            if len(ids)!=1 or uuid.UUID(ids[0]).version!=7:return
            sid=ids[0]
            import glob
            timestamp=int(sid.replace('-','')[:12],16)//1000
            files=[]
            # A copied or migrated rollout may no longer be in its UUID date
            # directory. The explicit resume ID can still resolve via the index.
            if '--last' in args:return
            for delta in (-86400,0,86400):
                day=time.strftime('%Y/%m/%d',time.gmtime(timestamp+delta))
                files.extend(glob.glob(glob.escape(os.path.join(root,day))+'/rollout-*-'+sid+'.jsonl'))
            if not files:
                matches=codex_project_threads(home,os.readlink(proc+'/cwd'),sid)
                if len(matches)==1:files.append(matches[0][1])
            if len(files)!=1:return
            path=files[0]
        else:return
    if os.path.realpath(path).startswith(os.path.realpath(root)+os.sep) and owned_file(path):
        return path,sid

def codex_response(payload):
    # Older rollouts without visible event messages only store response items.
    # Allow typed chat text, never tool calls, images, reasoning or developer
    # instructions. User-role context injected by the client is not a prompt.
    if payload.get('type')!='message' or payload.get('role') not in ('user','assistant'):return
    if payload.get('status') not in (None,'completed'):return
    role=payload['role']
    kind='input_text' if role=='user' else 'output_text'
    parts=payload.get('content')
    if not isinstance(parts,list):return
    texts=[]
    for part in parts:
        if not isinstance(part,dict) or part.get('type')!=kind or not isinstance(part.get('text'),str):return
        text=part['text']
        if role=='user' and text.lstrip().lower().startswith(('<','# agents.md ','# agents.md\n','[system')):return
        texts.append(text)
    return role,'\n\n'.join(texts)

# Claude logs what a slash command did, such as a new model or setting. Menus
# that were only closed again leave a line too, which says nothing new.
LOCAL_RESULT=re.compile(r'\s*<local-command-(stdout|stderr)>(.*)</local-command-\1>\s*\Z',re.S)
LOCAL_QUIET=re.compile(r'(?i)\s*(?:\(no content\)|no changes|kept model as\b.*|did not\b.*|.{0,80}\b(?:dismissed|cancell?ed|closed|goodbye|bye)\b.{0,40})?\s*\Z')

def command_result(text):
    found=LOCAL_RESULT.match(text) if isinstance(text,str) else None
    if not found:return
    text=_STYLES.sub('',found.group(2)).strip('\n').rstrip()
    if not LOCAL_QUIET.match(text):return dict(type='result',text=text[:20000])

# Claude also puts pasted text between two tags of its own. The words are what was sent.
PASTED=re.compile(r'</?pasted_content id="\w+"(?: path="[^"]*")?>\n?')

def reply_model(data,sid):
    if not isinstance(data,dict) or data.get('type')!='assistant' or data.get('sessionId')!=sid or data.get('isSidechain'):return
    message=data.get('message')
    name=message.get('model') if isinstance(message,dict) else None
    # Notices written by the CLI itself carry a placeholder in brackets.
    if not isinstance(name,str) or not name or name[0]=='<':return
    effort=data.get('effort')
    return dict(name=name[:120],effort=effort[:20] if isinstance(effort,str) else None)

def chat_record(data,kind,sid,responses=False):
    if not isinstance(data,dict):return
    if kind=='Claude':
        if data.get('sessionId')!=sid or data.get('isSidechain') or data.get('isMeta') or data.get('isCompactSummary'):return
        role=data.get('type')
        if role=='system' and data.get('subtype')=='local_command':return command_result(data.get('content'))
        message=data.get('message')
        if not isinstance(message,dict) or message.get('role')!=role or role not in ('user','assistant'):return
        text=message.get('content')
        if isinstance(text,list):
            text='\n\n'.join(item['text'] for item in text if isinstance(item,dict) and item.get('type')=='text' and isinstance(item.get('text'),str))
        if isinstance(text,str) and text.lstrip().startswith(('<local-command-','<command-name>','<system-reminder>','<task-notification>')):return command_result(text)
        if role=='user' and isinstance(text,str):text=PASTED.sub('',text)
    else:
        payload=data.get('payload')
        if not isinstance(payload,dict):return
        if data.get('type')=='event_msg':
            role={'user_message':'user','agent_message':'assistant'}.get(payload.get('type'))
            text=payload.get('message')
            if not role:return
        elif responses and data.get('type')=='response_item':
            result=codex_response(payload)
            if not result:return
            role,text=result
        else:return
        # Codex marks a finished plan with a tag of its own.
        if role=='assistant' and isinstance(text,str):text=re.sub(r'(?m)^</?proposed_plan>[ \t]*$\n?','',text)
    if isinstance(text,str) and text.strip():
        return dict(type='user' if role=='user' else 'reply',text=text.strip())

# Each page ends its backwards walk on a user message, including every reply
# in that turn. The byte cursor stays valid when new turns arrive. Transport
# limits are safeguards for exceptionally long turns, not message boundaries.
TRANSCRIPT_TURNS = 10
TRANSCRIPT_SCAN = 6*1024*1024
TRANSCRIPT_LINE = 12*1024*1024
TRANSCRIPT_CHARS = 140000
TRANSCRIPT_MAX_CHARS = 1024*1024
TRANSCRIPT_MAX_ROWS = 2048
CODEX_EVENT = re.compile(br'"type"\s*:\s*"(?:user_message|agent_message)"')

def transcript_end(f,size):
    # A writer may still be appending the final line. Do not advance the
    # refresh watermark across partial UTF-8 or JSON. Imported logs sometimes
    # finish at a complete JSON object without a trailing newline.
    if not size:return 0
    f.seek(size-1)
    if f.read(1)==b'\n':return size
    # A short unfinished line should not require reading megabytes on each
    # poll. Grow the tail window only if it is missing the previous newline.
    window=min(4096,TRANSCRIPT_LINE)
    while True:
        lower=max(0,size-window)
        f.seek(lower)
        buf=f.read(size-lower)
        start=buf.rfind(b'\n')+1
        if start or not lower:break
        if window>=TRANSCRIPT_LINE:return None
        window=min(window*2,TRANSCRIPT_LINE)
    try:json.loads(buf[start:])
    except (ValueError,RecursionError):return lower+start
    return size

def transcript_page(f,offset,kind,sid,since=0,stats=None):
    if stats is None:stats={}
    stats['skipped']=0
    stats['partial']=False
    stats['model']=None
    if offset==since:return [],since
    # A previous page may have stopped inside a single oversized record. Do
    # not parse a fragment as a complete message or count it more than once.
    f.seek(offset-1)
    fragment=f.read(1)!=b'\n' and f.seek(0,os.SEEK_END)>offset
    lower=max(since,offset-TRANSCRIPT_SCAN)
    f.seek(lower)
    buf=f.read(offset-lower)
    # Grow the scan only when a single long record fills the entire page.
    if lower>since and buf.rfind(b'\n',0,len(buf)-1)<0:
        start=max(since,offset-TRANSCRIPT_LINE)
        f.seek(start)
        buf=f.read(lower-start)+buf
        lower=start
    aligned=lower==since
    if not aligned:
        f.seek(lower-1)
        aligned=f.read(1)==b'\n'
    # In mixed logs, event_msg is authoritative. Check both sides of a page
    # boundary, including a refresh between an event and its companion item.
    responses=False
    if kind=='Codex' and not CODEX_EVENT.search(buf):
        f.seek(max(0,lower-65536))
        before=f.read(min(65536,lower))
        f.seek(offset)
        responses=not (CODEX_EVENT.search(before) or CODEX_EVENT.search(f.read(65536)))
    rows=[]
    size=turns=0
    boundary=None
    orphan=None
    end=buf.rfind(b'\n')+1 if fragment else len(buf)
    while end:
        split=buf.rfind(b'\n',0,end-1)
        if split<0 and not aligned:
            if end==len(buf):
                # A trace larger than the hard bound cannot be parsed safely.
                # Walk past it in bounded steps, leaving previous rows reachable.
                stats['skipped']+=1
                end=0
            break
        row=buf[split+1:end]
        if not row.strip():
            end=split+1
            continue
        try:
            data=json.loads(row)
            if kind=='Claude' and not stats['model']:
                used=reply_model(data,sid)
                if used:stats['model']=dict(used,at=lower+split+1)
            item=chat_record(data,kind,sid,responses)
        except (ValueError,TypeError,RecursionError):
            stats['skipped']+=1
            item=None
        if item:
            length=len(item['text'])
            if rows and (len(rows)>=TRANSCRIPT_MAX_ROWS or size+length>TRANSCRIPT_MAX_CHARS):break
            if rows and size+length>TRANSCRIPT_CHARS:
                if boundary:break
                # Some imported files contain only assistant messages. Keep
                # a size fallback in case this scan finds no prompt at all.
                if not orphan:orphan=len(rows),end,stats['skipped']
            item['id']=str(lower+split+1)
            size+=length
            rows.append(item)
            if item['type']=='user':
                turns+=1
                boundary=len(rows),split+1,stats['skipped']
                if turns>=TRANSCRIPT_TURNS or size>=TRANSCRIPT_CHARS:
                    end=split+1
                    break
        end=split+1
    # When a scan or transfer budget runs out halfway through the next older
    # turn, defer the whole turn. Its messages and skipped records must only
    # count once. A lone giant turn still makes progress in bounded chunks.
    checkpoint=boundary if lower+end>since else None
    if not turns:checkpoint=orphan
    if checkpoint:
        count,end,stats['skipped']=checkpoint
        del rows[count:]
    stats['partial']=bool(rows and not turns and lower+end>since)
    return list(reversed(rows)),lower+end

def transcript(q):
    p=check(q)
    kind=agent(p['cmd'],p['tty'])
    if not kind or p['cmd']!=q['command']:return dict(unavailable=True,reason='process')
    choice=q.get('choice')
    if choice and (not isinstance(choice,str) or not SESSION_ID.fullmatch(choice)):return {'changed':True}
    try:
        proc,args=agent_process(p,kind)
        if not proc:return dict(unavailable=True,reason='process')
        home=agent_home(proc,kind)
        if not home:return dict(unavailable=True,reason='access')
        try:found=conversation_file(proc,args,kind,home)
        except (OSError,ValueError,OverflowError):found=None
        confirmed=bool(found)
        if found and choice and choice!=found[1]:return {'changed':True}
        if not found and q.get('auto'):
            # Never list unrelated project titles or auto-select a fallback
            # during live polling. Only an explicit picker may do that.
            return dict(unavailable=True,reason='session')
        if not found:
            project_threads=codex_project_threads if kind=='Codex' else claude_project_threads
            options=project_threads(home,p['path'],choice) if p.get('path') else []
            if options and not choice:return dict(options=[item for item,path in options])
            found=next(((path,item['id']) for item,path in options if item['id']==choice),None)
            if choice and not found:return {'changed':True}
        if not found:return dict(unavailable=True,reason='session')
        path,sid=found
        fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
        with os.fdopen(fd,'rb') as f:
            info=os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.geteuid():return dict(unavailable=True,reason='access')
            # Resuming the same file under a different PID preserves its cursor.
            key=hashlib.sha256(('%s:%s:%s:%s'%(kind,sid,info.st_dev,info.st_ino)).encode()).hexdigest()
            if q.get('source') not in (None,key):return {'changed':True}
            since=q.get('since',0)
            if type(since)!=int or not 0<=since<=info.st_size or since and not q.get('source'):return {'changed':True}
            selected=sid if kind=='Codex' or choice else None
            if q.get('source') and q.get('cursor') is None and since==info.st_size:
                # No new bytes. Neither parse the log nor repeat a tmux
                # lookup when the response contains no conversation data.
                return dict(source=key,cursor=since,items=[],choice=selected,confirmed=confirmed,
                            fileEnd=since,skipped=0,pending=False,partial=False)
            file_end=transcript_end(f,info.st_size)
            if file_end is None:return dict(unavailable=True,reason='format')
            pos=file_end if q.get('cursor') is None else q['cursor']
            if type(pos)!=int or not since<=pos<=file_end:return {'changed':True}
            stats={}
            rows,cursor=transcript_page(f,pos,kind,sid,since,stats)
            if os.fstat(fd).st_size<file_end:return {'changed':True}
        current=check(q)
        if current['cmd']!=p['cmd']:return {'changed':True}
        return dict(source=key,cursor=cursor,items=rows,choice=selected,confirmed=confirmed,
                    fileEnd=file_end,skipped=stats['skipped'],partial=stats['partial'],model=stats['model'],pending=file_end<info.st_size)
    except (PermissionError,subprocess.TimeoutExpired):
        return dict(unavailable=True,reason='access')
    except OSError:
        return dict(unavailable=True,reason='session')
    except ValueError:
        return dict(unavailable=True,reason='format')


typed_at = {}
def type_keys(pane, data):
    send_bytes(pane,data)
    typed_at[pane]=time.monotonic()

def typing_done(pane):
    # Codex takes an Enter right behind typed text for part of a paste, and then
    # /model stays in the composer instead of opening the list.
    rest=typed_at.pop(pane,0)+.18-time.monotonic()
    if rest>0:time.sleep(rest)

def edit_command(q):
    # Only mirror a slash command name. Arguments and ordinary drafts stay local.
    old,new=q['before'],q['after']
    for word in (old,new):
        if word and not re.fullmatch(r'/[A-Za-z0-9_.:-]{0,100}',word):
            raise ValueError(tr('命令名无效。','Invalid command name.'))
    p=check(q,True)
    if not agent(p['cmd'],p['tty']):
        raise ValueError(tr('请在 Agent 对话中使用 / 命令。','Use slash commands in an agent session.'))
    common=len(os.path.commonprefix([old,new]))
    data=b'\x7f'*(len(old)-common)+new[common:].encode('ascii')
    if data: type_keys(p['id'],data)
    return True

_STYLES = re.compile(r'\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]|[\x00-\x08\x0b-\x1f\x7f]')
MENU_KEYS = ('Up','Down','Left','Right','Space','Tab','Escape','Enter','PageUp','PageDown','s')

def menu_key(q):
    # Guard both navigation and confirmation against a replaced UI. Compare the
    # prompt itself: a spinner or a blinking mark elsewhere is no reason to
    # refuse, a different command or cursor position is. A batch contains only
    # one direction, never a trailing automatic Enter.
    key,count,text,tail=q.get('key'),q.get('count',1),q.get('text'),q.get('tail')
    if type(tail)!=str or not tail.strip():raise ValueError('Invalid menu')
    if text is None:
        if (key not in MENU_KEYS or type(count)!=int or not 1<=count<=40 or
                (count!=1 and key not in ('Up','Down','Left','Right'))):
            raise ValueError(tr('无效的菜单操作。','Invalid menu action.'))
    elif type(text)!=str or len(text)>4000 or re.search(r'[\x00-\x1f\x7f]',text):
        raise ValueError(tr('请输入一行不超过 4000 字的内容。','Enter one line of up to 4,000 characters.'))
    if key=='Enter':typing_done(q['pane'])
    p=check(q,writing=True,history=True)
    if p['mode'] or not agent(p['cmd'],p['tty']):return False
    screen=run('capture-pane','-epJ','-S','-260','-t',p['id'])
    screen='\n'.join(_STYLES.sub('',line).rstrip() for line in screen.split('\n')).rstrip()
    if screen!=tail and not screen.endswith('\n'+tail):return False
    if text is None:run('send-keys','-t',p['id'],*([key]*count))
    else:
        # Ctrl+U first when the field already holds something.
        data=(b'\x15' if q.get('erase') else b'')+text.encode('utf8')
        if data:type_keys(p['id'],data)
    return True

def send_text(q):
    p = check(q, True)
    text = q['text'].replace('\r','\n')
    data = text.encode('utf8')
    if not data or len(data)>500000: raise ValueError(tr('消息为空或超过 500 KB。','The message is empty or exceeds 500 KB.'))
    if re.search(r'[\x00-\x08\x0b-\x1f\x7f]',text):
        raise ValueError(tr('消息含终端控制字符，请清除后再发送。','Remove terminal control characters before sending.'))
    name = 'tmuxlens-' + uuid.uuid4().hex
    try:
        run('load-buffer','-b',name,'-',data=data)
        check(q,True)
        run('paste-buffer','-p','-d','-b',name,'-t',p['id'])
    finally:
        try: run('delete-buffer','-b',name)
        except RuntimeError: pass
    if q.get('submit'):
        time.sleep(.18)
        check(q,True)
        run('send-keys','-t',p['id'],'Enter')
    return True

def resolve(path):
    if '\x00' in path: raise ValueError(tr('路径含无效字符','The path contains an invalid character.'))
    return os.path.abspath(os.path.expanduser(path))

def preview_file(q):
    """Read bounded previews without a persistent stream or a temporary file."""
    import codecs
    path=resolve(q['path'])
    ext=os.path.splitext(path)[1].lower()
    images={'.png':'png','.jpg':'jpeg','.jpeg':'jpeg','.gif':'gif','.webp':'webp','.bmp':'bmp'}
    text_kinds={'.txt':'text','.md':'markdown','.markdown':'markdown','.py':'python','.pyw':'python'}
    if ext not in images and ext not in text_kinds:
        raise ValueError(tr('该格式暂不支持预览。','Preview is unavailable for this file type.'))
    if not stat.S_ISREG(os.stat(path).st_mode):
        raise ValueError(tr('只能预览普通文件。','Only regular files can be previewed.'))
    fd=os.open(path,os.O_RDONLY|os.O_NONBLOCK|os.O_NOCTTY)
    try:
        info=os.fstat(fd)
        if not stat.S_ISREG(info.st_mode):raise ValueError(tr('只能预览普通文件。','Only regular files can be previewed.'))
        size=info.st_size
        fingerprint=':'.join(map(str,(info.st_dev,info.st_ino,size,info.st_mtime_ns,info.st_ctime_ns)))
        if ext in images:
            if size>12*1024*1024:raise ValueError(tr('图片超过 12 MB，请下载原图查看。','The image exceeds 12 MB. Download it to view the original.'))
            if not size:raise ValueError(tr('图片文件为空。','The image file is empty.'))
            offset=int(q.get('offset',0))
            part=CHUNK*3
            if offset<0 or offset>=size or offset%part:raise ValueError(tr('图片分段无效。','Invalid image chunk.'))
            if offset and q.get('fingerprint')!=fingerprint:
                raise ValueError(tr('远端图片已变化，请重新打开。','The remote image changed. Reopen it to refresh.'))
            length=min(part,size-offset)
        else:
            offset=0
            length=min(size,256*1024)
        with os.fdopen(fd,'rb',closefd=False) as f:
            if offset:f.seek(offset)
            raw=f.read(length)
        after=os.fstat(fd)
        if len(raw)!=length or after.st_mtime_ns!=info.st_mtime_ns or after.st_size!=size:
            raise ValueError(tr('远端文件已变化，请重新打开。','The remote file changed. Reopen it to refresh.'))
    finally:
        os.close(fd)
    if ext in images:
        mime=images[ext]
        if not offset:
            signatures={'png':b'\x89PNG\n\x1a\n','jpeg':b'\xff\xd8\xff','gif':b'GIF8','webp':b'RIFF','bmp':b'BM'}
            if not raw.startswith(signatures[mime]) or (mime=='webp' and raw[8:12]!=b'WEBP'):
                raise ValueError(tr('图片格式与文件扩展名不符。','The image format does not match the file extension.'))
        return dict(kind='image',mime='image/'+mime,size=size,part=part,fingerprint=fingerprint,
                    data=base64.b64encode(raw).decode('ascii'))
    truncated=size>length
    codecs_list=('utf-16',) if raw.startswith((b'\xff\xfe',b'\xfe\xff')) else ('utf-8-sig','gb18030')
    for encoding in codecs_list:
        try:
            text=codecs.getincrementaldecoder(encoding)().decode(raw,final=not truncated)
        except UnicodeError:
            continue
        if '\x00' in text:break
        return dict(kind=text_kinds[ext],text=text,size=size,truncated=truncated,
                    encoding='UTF-8' if encoding=='utf-8-sig' else encoding.upper())
    raise ValueError(tr('文件可能是二进制内容，或编码无法识别。','This file may be binary or use an unsupported text encoding.'))

def entry_id(info):
    return '%s:%s:%s' % (info.st_dev,info.st_ino,info.st_ctime_ns)

def listing(q):
    path = resolve(q['path'])
    result = []
    truncated = False
    with os.scandir(path) as entries:
        for item in entries:
            if not q.get('hidden') and item.name.startswith('.'): continue
            try:
                # Windows DirEntry.stat omits the file ID. Match the deletion check there too.
                info = os.lstat(item.path) if os.name=='nt' else item.stat(follow_symlinks=False)
                link = stat.S_ISLNK(info.st_mode)
                isdir = item.is_dir() if link else stat.S_ISDIR(info.st_mode)
                if not isdir and not link and not stat.S_ISREG(info.st_mode): continue
                size = 0 if isdir else info.st_size
            except OSError: continue
            result.append([item.name, isdir, size, entry_id(info), link])
            if len(result) == 3000:
                truncated = True
                break
    result.sort(key=lambda r:(not r[1], r[0].lower()))
    return dict(path=path,parent=os.path.dirname(path),items=result,truncated=truncated)

def change_file(q):
    name=q['name']
    if not isinstance(name,str) or not name.strip() or name in ('.','..') or re.search(r'[/\x00-\x1f\x7f]',name):
        raise ValueError(tr('请输入单个名称，不含 / 或控制字符。','Enter one name without / or control characters.'))
    parent=resolve(q['path'])
    if not q['path'] or not os.path.isabs(q['path']): raise ValueError(tr('请重新打开目录。','Reopen the folder.'))
    target=os.path.join(parent,name)
    action=q['action']
    if action in ('file','folder'):
        try:
            if action=='folder': os.mkdir(target)
            else:
                with open(target,'xb'): pass
        except FileExistsError:
            raise ValueError(tr('同名文件或文件夹已存在。','A file or folder with that name already exists.'))
        return True
    if action!='delete' or q.get('confirm')!=name:
        raise ValueError(tr('请确认要删除的名称。','Confirm the name to delete.'))
    info=os.lstat(target)
    if q.get('entry')!=entry_id(info):
        raise ValueError(tr('目标已经改变，请刷新文件列表。','The item changed. Refresh the file list.'))
    if stat.S_ISDIR(info.st_mode):
        try:
            os.rmdir(target)
        except OSError as error:
            import errno
            if error.errno not in (errno.ENOTEMPTY,errno.EEXIST): raise
            if not q.get('recursive'): return {'notEmpty':True}
            if not shutil.rmtree.avoids_symlink_attacks or os.path.ismount(target):
                raise ValueError(tr('无法安全删除此目录。','This folder cannot be removed safely.'))
            shutil.rmtree(target)
    elif stat.S_ISREG(info.st_mode) or stat.S_ISLNK(info.st_mode):
        os.unlink(target)
    else:
        raise ValueError(tr('不支持删除此类型。','Unsupported file type.'))
    return True

def publish(temp, target):
    """Move an upload into place without replacing an existing file."""
    try:
        os.link(temp,target)
        return
    except FileExistsError:
        raise
    except OSError:
        pass
    # Some network, FUSE and shared file systems have no hard links.
    os.close(os.open(target,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600))
    try:
        os.replace(temp,target)
    except OSError:
        os.unlink(target)
        raise

def cancel(k):
    state = uploads.pop(k,None)
    if state:
        state['f'].close()
        try: os.unlink(state['tmp'])
        except FileNotFoundError: pass
        # A canceled handoff leaves no empty folder behind.
        if state.get('made'):
            try: os.rmdir(os.path.dirname(state['dest']))
            except OSError: pass
    stream = downloads.pop(k,None)
    if stream: stream.close()

def transfer(q):
    op, k = q['op'], q['key']
    if op=='cancel':
        cancel(k)
        return True
    if op=='upload':
        directory, name = resolve(q['path']), q['name']
        if not name or name in ('.','..') or os.path.basename(name)!=name or any(ord(c)<32 for c in name):
            raise ValueError(tr('文件名无效','Invalid file name.'))
        if k in uploads: raise ValueError(tr('正在上传此文件','This file is already uploading.'))
        temp = tempfile.NamedTemporaryFile(dir=directory,prefix='.tmuxlens-',delete=False)
        uploads[k] = dict(f=temp, tmp=temp.name, dest=os.path.join(directory,name), size=int(q['size']), window=window(q))
        return True
    if op=='write':
        state = uploads[k]
        if state['f'].tell()!=q['offset']: raise ValueError(tr('文件偏移不匹配','The upload offset does not match.'))
        data = base64.b64decode(q['data'],validate=True)
        if len(data)>CHUNK or 0<=state['size']<state['f'].tell()+len(data): raise ValueError(tr('文件长度不匹配','The file size does not match.'))
        state['f'].write(data)
        return len(data)
    if op=='finish':
        state = uploads[k]
        if state['size']!=state['f'].tell(): raise ValueError(tr('文件传输不完整','The file transfer is incomplete.'))
        state['f'].flush()
        state['f'].close()
        stem,ext = os.path.splitext(state['dest'])
        for i in range(10000):
            target = state['dest'] if i==0 else '%s_%d%s'%(stem,i,ext)
            try: publish(state['tmp'],target)
            except FileExistsError: continue
            cancel(k)
            return target
        raise ValueError(tr('重名文件过多','Too many files share this name.'))
    if op=='download':
        path = resolve(q['path'])
        if not stat.S_ISREG(os.stat(path).st_mode): raise ValueError(tr('请选择普通文件','Select a regular file.'))
        f = open(path,'rb')
        downloads[k] = f
        return os.fstat(f.fileno()).st_size
    if op=='read':
        f = downloads[k]
        if f.tell()!=q['offset']: raise ValueError(tr('下载偏移不匹配','The download offset does not match.'))
        data = f.read(CHUNK)
        return base64.b64encode(data).decode('ascii')
    raise ValueError(tr('未知的文件操作','Unknown file operation.'))

# Handing a project over to another server. The agent on this side writes HANDOFF.md and
# pack.json into a small folder of the project. The app carries one archive across, and the
# agent on the other side starts by reading HANDOFF.md.
HANDOFF = '.tmuxlens'
CACHES = {'__pycache__','.mypy_cache','.pytest_cache','.ruff_cache','.ipynb_checkpoints',HANDOFF}
# Environments hold absolute paths, so they are rebuilt on the other side.
ENVIRONMENTS = {'pyvenv.cfg','conda-meta'}
SECRETS = re.compile(r'\.env(?:\.(?!example$|sample$|template$).*)?|\.(?:netrc|git-credentials|pypirc|npmrc)|'
                     r'id_(?:rsa|dsa|ecdsa|ed25519)|credentials(?:\.json)?|.+\.(?:pem|key|p12|pfx)',re.I)

def within(root, path):
    return path==root or path.startswith(root.rstrip('/')+'/')

def travel(root, picked, left):
    """Yield everything the archive takes along. What has to stay behind goes to left."""
    real=os.path.realpath(root)
    stack=list(reversed(picked))
    while stack:
        rel=stack.pop()
        full,name=os.path.join(root,rel),os.path.basename(rel)
        try:
            info=os.lstat(full)
            link=''
            if stat.S_ISDIR(info.st_mode):
                if name in CACHES: continue
                names=sorted(os.listdir(full))
                if name=='node_modules' or ENVIRONMENTS.intersection(names): raise ValueError()
                stack.extend(rel+'/'+n for n in reversed(names))
            elif stat.S_ISLNK(info.st_mode):
                link=os.readlink(full)
                if os.path.isabs(link) or not within(real,os.path.realpath(full)): raise ValueError()
            elif not stat.S_ISREG(info.st_mode) or SECRETS.fullmatch(name): raise ValueError()
        except (OSError,ValueError):
            left.append(rel)
            continue
        yield rel,full,info,link

def chosen(root, paths):
    """Clean relative paths inside the project, without the ones that another one already covers."""
    found=[]
    for path in paths:
        if not path or '\x00' in path: continue
        rel=os.path.relpath(os.path.join(root,path),root)
        if rel!='.' and rel.split('/')[0]!='..' and rel not in found: found.append(rel)
    return [rel for rel in found if not any(rel!=other and within(other,rel) for other in found)]

def handoff_name(token):
    """Every conversation has one folder of its own, so only its latest document is ever kept."""
    return hashlib.sha256(token.encode()).hexdigest()[:8]

def handoff_place(q):
    root=check(q)['path']
    return root,os.path.join(root,HANDOFF,handoff_name(q['token']))

def handoff_begin(q):
    root,folder=handoff_place(q)
    try:
        os.makedirs(folder,exist_ok=True)
        ignore=os.path.join(root,HANDOFF,'.gitignore')
        if not os.path.exists(ignore):
            with open(ignore,'w') as f: f.write('*\n')
    except OSError as error:
        raise ValueError(tr('不能在项目目录里新建文件夹：','Cannot create a folder in the project: ')+(error.strerror or str(error)))
    return dict(root=root,folder=folder)

def handoff_last(q):
    """The finished document of this conversation. It can be used again after a handoff was left.
    Without one, the newest in the project whose conversation is not open any more, with its title."""
    root,own=handoff_place(q)
    base=os.path.dirname(own)
    def finished(folder):
        state=handoff_state(dict(folder=folder))
        if state['doc'] and state['pack']: return os.stat(os.path.join(folder,'HANDOFF.md')).st_mtime,folder
    found,title=finished(own),''
    if not found:
        open_now={handoff_name(p['token']) for p in panes()}
        try: names=sorted(os.listdir(base),reverse=True)[:200]
        except OSError: return None
        found=max(filter(None,(finished(os.path.join(base,name)) for name in names if name not in open_now)),default=None)
        if not found: return None
        with open(os.path.join(found[1],'HANDOFF.md'),encoding='utf8',errors='replace') as f: text=f.read(8000)
        title=next((line.strip('# \t') for line in text.splitlines() if line.startswith('#')),'')[:100]
    return dict(root=root,folder=found[1],age=max(0,int(time.time()-found[0])),title=title)

NOTE = re.compile(r'\s*<!-- tmuxlens -->.*?<!-- /tmuxlens -->\s*',re.S)

def handoff_note(q):
    """End the document with the list of what travels along. It replaces an earlier list."""
    path=os.path.join(q['folder'],'HANDOFF.md')
    info=os.stat(path)
    with open(path,encoding='utf8',errors='surrogateescape') as f: text=f.read()
    text=NOTE.sub('\n\n',text).rstrip()+'\n\n<!-- tmuxlens -->\n'+q['text']+'\n<!-- /tmuxlens -->\n'
    # A new file works even if the agent left a read-only one. It keeps the time of the agent's own words.
    fd,made=tempfile.mkstemp(dir=q['folder'])
    with os.fdopen(fd,'w',encoding='utf8',errors='surrogateescape') as f: f.write(text)
    os.chmod(made,stat.S_IMODE(info.st_mode)|0o600)
    os.utime(made,ns=(info.st_atime_ns,info.st_mtime_ns))
    os.replace(made,path)
    return text[:400000]

def wishlist(folder):
    """What the agent recommends to take along, or None while pack.json is missing or half written."""
    try:
        with open(os.path.join(folder,'pack.json'),'rb') as f: data=json.loads(f.read(1<<20).decode('utf8'))
    except (OSError,ValueError):
        return None
    if isinstance(data,dict): data=next((v for v in data.values() if isinstance(v,list)),[])
    rows=[]
    for item in data if isinstance(data,list) else []:
        if isinstance(item,str): item=dict(path=item)
        if isinstance(item,dict) and isinstance(item.get('path'),str):
            rows.append((os.path.expanduser(item['path'].strip()),str(item.get('reason') or '')[:300],
                         str(item.get('level')).strip().lower()=='high'))
    return rows[:200]

def handoff_state(q):
    def stamp(name):
        try: info=os.stat(os.path.join(q['folder'],name))
        except OSError: return ''
        return '%d:%d'%(info.st_mtime_ns,info.st_size) if info.st_size else ''
    # pack.json is written last, so a new one means that both files are ready.
    return dict(doc=stamp('HANDOFF.md'),pack=stamp('pack.json') if wishlist(q['folder']) is not None else '')

def handoff_contents(q):
    """The recommended files, or those the user adds, with their sizes and what has to stay."""
    root=q['root']
    limit=time.monotonic()+12
    left,found=[],{}
    for path,reason,must in [(path,'',False) for path in q['added']] if 'added' in q else wishlist(q['folder']) or []:
        rel=(chosen(root,[path]) or [None])[0]
        if not rel or CACHES.intersection(rel.split('/')): left.append(path)
        elif os.path.lexists(os.path.join(root,rel)): found.setdefault(rel,(reason,must))
    items=[]
    for rel,(reason,must) in sorted(found.items(),key=lambda item:not item[1][1]):
        size=files=0
        partial=False
        for _,_,info,_ in travel(root,[rel],left):
            if stat.S_ISREG(info.st_mode):
                size+=info.st_size
                files+=1
            if time.monotonic()>limit:
                partial=True
                break
        if rel in left: continue
        items.append(dict(path=rel,dir=os.path.isdir(os.path.join(root,rel)),size=size,files=files,
                          partial=partial,reason=reason,must=must))
    return dict(items=items,left=left[:200])

class Package:
    """A tar.gz that is made while it is read, so it needs no space on this server."""
    def __init__(self, root, picked, doc, name):
        self.sent=self.done=0
        self.ended=False
        self.buffer=b''
        self.parts=self.make(root,picked,doc,name)
    def make(self, root, picked, doc, name):
        box=io.BytesIO()
        out=gzip.GzipFile(filename='',mode='wb',compresslevel=1,fileobj=box,mtime=0)
        def members():
            yield name,doc,os.stat(doc),''
            ignore=os.path.join(root,HANDOFF,'.gitignore')
            if name.startswith(HANDOFF+'/') and os.path.isfile(ignore): yield HANDOFF+'/.gitignore',ignore,os.stat(ignore),''
            for item in travel(root,chosen(root,picked),[]):
                if item[0]!=name: yield item
        for rel,full,info,link in members():
            entry=tarfile.TarInfo(rel)
            entry.mtime=int(info.st_mtime)
            entry.mode=0o755 if info.st_mode&0o100 else 0o644
            source=None
            if link: entry.type,entry.linkname=tarfile.SYMTYPE,link
            elif stat.S_ISDIR(info.st_mode): entry.type=tarfile.DIRTYPE
            else:
                try: source=open(full,'rb')
                except OSError: continue
                entry.size=info.st_size
            out.write(entry.tobuf(tarfile.PAX_FORMAT,'utf-8','surrogateescape'))
            if source:
                with source:
                    rest=entry.size
                    while rest:
                        # A log can shrink meanwhile. The size in its header has to stay true.
                        data=source.read(min(rest,CHUNK)) or bytes(min(rest,CHUNK))
                        out.write(data)
                        rest-=len(data)
                        self.done+=len(data)
                        yield box.getvalue()
                        box.seek(0)
                        box.truncate()
                out.write(bytes(-entry.size%512))
        out.write(bytes(1024))
        out.close()
        yield box.getvalue()
    def read(self, offset):
        if self.ended: return dict(data='',done=self.done,end=True)
        if offset!=self.sent: raise ValueError(tr('下载偏移不匹配','The download offset does not match.'))
        while len(self.buffer)<CHUNK:
            part=next(self.parts,None)
            if part is None:
                self.ended=True
                break
            self.buffer+=part
        data,self.buffer=self.buffer[:CHUNK],self.buffer[CHUNK:]
        if self.buffer: self.ended=False
        self.sent+=len(data)
        return dict(data=base64.b64encode(data).decode('ascii'),done=self.done,end=self.ended)
    def close(self):
        self.parts.close()

def same(path, source, size):
    """Read a member of the archive and compare it with the file that is already there."""
    equal=os.path.isfile(path) and os.path.getsize(path)==size
    with open(path,'rb') if equal else io.BytesIO() as f:
        for data in iter(lambda:source.read(CHUNK),b''):
            equal=equal and f.read(len(data))==data
    return equal

def unpack(archive, root):
    """Unpack beside what is already there. Only an earlier handoff is replaced, and nothing leaves the folder."""
    real=os.path.realpath(root)
    kept=[]
    count=0
    with gzip.open(archive,'rb') as raw:
        with tarfile.open(fileobj=raw,mode='r|') as tar:
            for entry in tar:
                name=entry.name
                path=os.path.join(root,name)
                if os.path.isabs(name) or '..' in name.split('/') or not (entry.isreg() or entry.isdir() or entry.issym()):
                    raise ValueError(tr('压缩包里有不该出现的路径：','The archive holds an unexpected path: ')+name[:200])
                # An existing link may lead to somewhere else on this server.
                if not within(real,os.path.realpath(os.path.dirname(path))):
                    kept.append(name)
                    continue
                if entry.isdir():
                    if not os.path.isdir(path):
                        if os.path.lexists(path): kept.append(name)
                        else: os.makedirs(path)
                    continue
                os.makedirs(os.path.dirname(path),exist_ok=True)
                if entry.issym():
                    if os.path.lexists(path): kept.append(name)
                    elif within(real,os.path.realpath(os.path.join(os.path.dirname(path),entry.linkname))): os.symlink(entry.linkname,path)
                    continue
                source=tar.extractfile(entry)
                if name.startswith(HANDOFF+'/') and os.path.lexists(path): os.unlink(path)
                try: fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o755 if entry.mode&0o100 else 0o644)
                except FileExistsError:
                    if not same(path,source,entry.size): kept.append(name)
                    continue
                with os.fdopen(fd,'wb') as f: shutil.copyfileobj(source,f,CHUNK)
                os.utime(path,(entry.mtime,entry.mtime))
                count+=1
        # Read to the end, where gzip checks that everything arrived unharmed.
        while raw.read(CHUNK): pass
    return dict(files=count,kept=kept[:20],more=max(0,len(kept)-20))

def handoff_unpack(q):
    state=uploads.pop(q['key'])
    try:
        state['f'].close()
        return unpack(state['tmp'],os.path.dirname(state['dest']))
    finally:
        os.unlink(state['tmp'])

def handoff_look(q):
    """Is this a good folder to put the project in?"""
    path=resolve(q['path'].strip() or HOME)
    above=path
    while not os.path.lexists(above): above=os.path.dirname(above)
    found=dict(path=path,exists=above==path,ok=os.path.isdir(above) and os.access(above,os.W_OK|os.X_OK),items=0,free=0)
    try:
        found['free']=shutil.disk_usage(above).free
        if found['exists']: found['items']=len(os.listdir(path))
    except OSError: pass
    return found

def ask_agent(launch, *args):
    """Run codex or claude once for an answer about itself. This starts no session."""
    try:
        done=subprocess.run(agent_command(launch,*args),stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT,timeout=15,start_new_session=True)
    except (OSError,TypeError,subprocess.TimeoutExpired):
        return 1,''
    return done.returncode,done.stdout.decode('utf8','replace')

def codex_models(text):
    try: data=json.JSONDecoder().raw_decode(text[text.index('{'):])[0]['models']
    except (ValueError,KeyError,TypeError): return []
    return [dict(id=m['slug'],name=m.get('display_name') or m['slug'],
                 efforts=[e['effort'] for e in m.get('supported_reasoning_levels') or [] if isinstance(e,dict) and e.get('effort')])
            for m in data if isinstance(m,dict) and m.get('slug') and m.get('visibility')=='list']

def claude_options(text):
    """Model aliases and effort levels as this release lists them in its own help."""
    model=re.search(r'--model <model>(.*?)\n\s+-',text,re.S)
    effort=re.search(r'--effort <level>[^(]*\(([^)]*)\)',text)
    names=re.findall(r"'([a-z]+)'",model.group(1)) if model else []
    levels=re.findall(r'[a-z]+',effort.group(1)) if effort else []
    return [dict(id=n,name=n.capitalize(),efforts=levels) for n in names],levels

def agent_facts(launch):
    if not agent_command(launch): return dict(installed=False)
    if launch=='codex':
        code,text=ask_agent(launch,'login','status')
        signed=False if 'not logged in' in text.lower() else True if code==0 else None
        models=codex_models(ask_agent(launch,'debug','models')[1])
        return dict(installed=True,signed=signed,models=models,efforts=[])
    code,text=ask_agent(launch,'auth','status')
    found=re.search(r'"loggedIn":\s*(true|false)',text)
    models,efforts=claude_options(ask_agent(launch,'--help')[1])
    return dict(installed=True,signed=found and found.group(1)=='true',models=models,efforts=efforts)

def handoff_agents(q):
    facts={}
    def look(launch): facts[launch]=agent_facts(launch)
    workers=[threading.Thread(target=look,args=(launch,),daemon=True) for launch in ('claude','codex')]
    for worker in workers: worker.start()
    for worker in workers: worker.join()
    return facts

def handoff(q):
    action,key=q['action'],q.get('key')
    if action=='begin': return handoff_begin(q)
    if action=='last': return handoff_last(q)
    if action=='state': return handoff_state(q)
    if action=='note': return handoff_note(q)
    if action=='look': return handoff_look(q)
    if action=='pack':
        downloads[key]=Package(q['root'],q['picked'],os.path.join(q['folder'],'HANDOFF.md'),q['name'])
        return True
    if action=='read': return downloads[key].read(q['offset'])
    if action=='receive':
        path=resolve(q['path'])
        made=not os.path.isdir(path)
        try: os.makedirs(path,exist_ok=True)
        except OSError as error: raise ValueError(tr('不能新建这个目录：','Cannot create this folder: ')+(error.strerror or str(error)))
        transfer(dict(q,op='upload',path=path,name='handoff.tar.gz',size=-1))
        uploads[key]['made']=made
        return path
    raise ValueError(tr('不支持的操作。','Unsupported operation.'))

# These can take a while. Input and other windows must not wait for them.
SLOW = {'contents':handoff_contents,'agents':handoff_agents,'unpack':handoff_unpack}

def schedule_handoff(q):
    def work():
        try: emit(dict(id=q['id'],ok=True,value=SLOW[q['action']](q)))
        except Exception as error: emit(dict(id=q['id'],ok=False,error=str(error)[:500]))
    threading.Thread(target=work,daemon=True).start()

# Status monitoring is limited to registered agent panes. Never store a transcript,
# compare two unrelated panes, or use a quiet timer alone as a completion signal.
def _pattern(s):
    return re.compile(s,re.I)

_RULE=_pattern(r'^[─━╌┄═]{5,}$')
_CODEX_END=_pattern(r'^Worked for\s+(?:<?\d+(?:\.\d+)?\s*[dhms]\s*){1,5}(?:[•·]\s*[^•·]{0,42}\d{1,2}:\d\d(?:\s*[AP]M)?)?$')
_CLAUDE_END=_pattern(r'^[✻✽✳✢✶✦✴*]\s*[a-z]{2,35}\s+for\s+(?:\d+(?:\.\d+)?\s*[dhms]\s*){1,5}(?:[·•]\s*(?:done\s+)?\d{1,2}:\d\d(?:\s*[AP]M)?)?(?:\s*[·•].*)?$')
_BUSY=_pattern(r'\b(?:esc(?:ape)?\s+to\s+(?:interrupt|stop|cancel)|ctrl\+c to interrupt|press esc to interrupt)\b|^[◦✻✽✢✶✦✳⠁-⣿]\s*[^…\n]{1,56}(?:…|\.{3})(?:\s|\(|$)|按\s*(?:esc|escape)\s*(?:中断|停止|取消)')
_CLAUDE_SPINNER=_pattern(r'^[·✴✺*][\ufe0e\ufe0f]?\s*[\w’\' -]{1,48}ing(?:\s+[\w’\' -]{1,48})?(?:…|\.{3})(?:\s|\(|$)')
_ASK=_pattern(r'would you like to (?:run|allow|proceed|make|apply|grant)|do you want to (?:run|allow|proceed|make|apply|trust|continue|create|edit|overwrite|use|fetch)|(?:waiting for|requires?) (?:your )?(?:approval|permission|confirmation)|enter to (?:select|confirm|submit (?:answer|all))|space to toggle|tab to amend|esc to (?:deny|decline|reject)|(?:等待|需要)(?:你|用户)?(?:授权|批准|选择|确认)|请选择(?:一个|操作)|是否允许')
_BLOCKED=_pattern(r'^(?:[!⚠⎿✗●•■⛔]\s*)?(?:interrupted\b|conversation interrupted|turn aborted|operation cancel+ed|error:|api error|connection error|request failed|you.ve hit your (?:limit|usage)|rate limit reached|not logged in|failed to (?:connect|stream)|已中断|已取消|请求失败|任务失败|连接失败|出错了)')
_BG=_pattern(r'\b(?:[1-9]\d*\s+(?:background (?:terminal|task|job|process|shell)|shell)s?(?:\s+still running)?|[1-9]\d*\s+(?:agent|task|job|process|terminal)s?\s+(?:still )?(?:running|active)|[1-9]\d*\s+(?:active|running)\s+(?:agent|task|job)s?|(?:shell|process|task|job|agent)s?\s+still running)\b|[1-9]\d*\s*个?(?:后台任务|后台终端|进程仍在运行)')
_PENDING=_pattern(r'还没(?:有)?(?:跑完|结束|完成|做完|通过)|尚未(?:完成|结束|通过)|未全部完成|未完成|(?:任务|训练|实验|测试|进程|作业|脚本|评估|命令|评测|任务队列|run).{0,12}(?:仍在|还在|正在|继续)(?:正常)?(?:跑|运行|执行|训练|排队|处理|评估|进行)|(?:正在|仍在|还在|继续)(?:后台)?(?:等待|运行|训练|监控|监督|执行|跑|排队|跟进|观察|盯)|(?:已|转到|在|放到)后台(?:启动|执行|跑|运行)|(?:我会|我将|接下来|下一步我|等它|跑完后|结束后|有结果).{0,15}(?:继续|等|检查|再|会|监控|盯|执行|汇报|反馈|测试)|\b(?:still (?:running|working|in progress|pending)|not (?:yet )?(?:done|finished|complete)|running in (?:the )?background|in progress|i.ll (?:keep|continue|wait|monitor)|waiting for (?:the )?(?:job|tests?|run|training))\b')
_PROBLEM=_pattern(r'任务(?:已)?失败|未能完成|无法完成|需要你(?:先|提供|决定|操作|确认|授权)|因.{0,12}被阻塞|执行失败|测试未通过|仍有.{0,6}失败|未解决|没有完成|\b(?:task failed|unable to complete|could not complete|still blocked|tests? failed|needs? your (?:approval|input))\b')
_SUCCESS=_pattern(r'(?:^|[\s，。！：:、,;；])(?:我|本次|这轮|本轮|当前)?(?:全部|所有|这个|这项|该)?(?:任务|工作|问题|代码|改动|修改|修复|训练|实验|脚本|文件|部署|测试|验证|检查|评估|评测|功能|需求|改动|优化)?(?:都|均|全部)?(?:已经?|现已|顺利|成功|彻底|按要求)?(?:完成|做完|搞定|改好|处理好|跑完|修好|修复|解决|实现|更新|保存|提交|部署|交付|生成|清理|删除|添加|上传|下载|合并|结束|通过|验证通过|测试通过)(?:了)?(?=$|[\s，。！：:、,;；.]|全部|所有|本次|这次|你|该)|\b(?:all done|task (?:is )?complete(?:d)?|successfully (?:completed|finished|fixed|implemented|deployed)|all (?:\d+ )?(?:tests|checks) pass(?:ed)?|i.ve (?:completed|finished|fixed|implemented)|implemented (?:the|your)|fixed (?:the|your))\b')
_INTERIM=_pattern(r'(?:第[一二三四五六七八九十\d]+(?:步|阶段)|当前阶段|部分|暂时|初步|阶段性).{0,10}(?:完成|通过|结束)|(?:接下来|下一步|稍后|稍等|还要|还需|尚有|有待|还剩|仍需|正在|我会继续|我再|我去|等跑完|等结束)|(?:作业|任务|训练|实验).{0,12}(?:已提交|已启动|已开始|进行中|在跑|排队中)|(?:已提交|已启动|已开始).{0,12}(?:训练|作业|实验|后台任务)|\b(?:next i|step \d+ (?:complete|done)|partially|submitted|queued|launched|i am working|i.m working|i will now)\b')
_FINISHED=_pattern(r'^(?:done|finished|completed|fixed|implemented)(?:[.!。！\s]|$)|(?:^|[。！\n]\s*)(?:已经?|现已|我已|我已经)(?:将|把|按|为你|在).{0,36}(?:修复|完成|解决|更新|处理好|改好|修好|交付|实现|合并|跑完)(?:了|[，。！\s]|$)|(?:全部|所有|各项|全部测试|所有测试|所有检查|所有任务|所有实验|所有训练|这个问题|该问题|这项任务)(?:均|都)?(?:已|已经)?(?:通过|完成|结束|解决|修复|跑完)(?:了|[，。！\s]|$)')
_HYPOTHETICAL=_pattern(r'(?:如果|假如|当你|示例|例如|比如|假设|一旦|计划|预计|预期|等到|只要|可以说|你可以|完成后|完成时|完成前|完成就|尚有|尚需|还在跑|依然在|没有通过|并未|未全部|还不能|还没有|并没有|未验证|待验证|尚待|尚不|未实际|仍有问题)|\b(?:if you|if the|once the|for example|not done|not complete|not finished|not yet|not all|not verified)\b')
_POSITIVE=_pattern(r'(?:已经?|全部|均已|都已|成功|顺利|完毕|通过|搞定|做完|处理好|改好|修好|跑完|了[，！。.\s]|^(?:任务|工作|训练|实验|测试)?完成(?:[，！。.\s]|$))|\b(?:done|completed|finished|implemented|fixed|successfully|passed|pass)\b')
def task_signals(kind,screen,native=''):
    lines=[s.strip() for s in screen.replace('\xa0',' ').splitlines() if s.strip()]
    marker='❯' if kind=='Claude' else '›'
    idx=next((i for i in range(len(lines)-1,max(-1,len(lines)-8),-1)
              if lines[i].startswith(marker)),None)
    prompt=idx is not None
    tail=lines[-12:]
    controls=lines[idx+1:] if prompt else lines[-3:]
    body=lines[:idx] if prompt else list(lines)
    while body and _RULE.fullmatch(body[-1]):body.pop()
    endre=_CLAUDE_END if kind=='Claude' else _CODEX_END
    end=body.pop() if body and endre.fullmatch(body[-1]) else ''
    # A decorated "── Worked for ... ──" divider can precede another tool call.
    # Only an undecorated closing footer immediately before the composer counts.
    active=any(_BUSY.search(s) for s in tail[-6:]) or native in ('running','busy','working','processing','active')
    if kind=='Claude' and not active:
        active=any(_CLAUDE_SPINNER.match(s) and (not s.startswith('*') or '(' in s) for s in tail[-6:])
    approval=native in ('waiting_for_permission','waiting_for_input','needs_input','awaiting_approval') or any(_ASK.search(s) for s in tail[-7:])
    background=any(_BG.search(s) for s in controls+[end])
    failure=any(_BLOCKED.search(s) for s in body[-3:])
    chunk=[]
    for s in reversed(body[-14:]):
        if s.startswith(('›','❯','⎿','└')) or _RULE.fullmatch(s) or endre.fullmatch(s):break
        chunk.append(s)
        if re.match(r'^[•●⏺]\s',s):break
    text=' '.join(reversed(chunk)).replace('*','').replace(chr(96),'').strip('●•⏺ ')
    text=re.sub(r'(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff])','',text)
    # Compare a short digest locally, never return or save the underlying text.
    footer=re.split(r'\s*[·•]\s*[1-9]\d*\s+(?:shell|task|agent)',end,flags=re.I)[0]
    stamp=hashlib.blake2s((footer+'\n'+text).encode(),digest_size=12).digest()
    if failure:state='blocked'
    elif approval:state='ask'
    elif active:state='busy'
    elif background:state='background'
    elif not prompt:state='unclear'
    elif _PROBLEM.search(text):state='blocked'
    elif _PENDING.search(text) or _INTERIM.search(text):state='pending'
    elif text.endswith(('?','？')) or _HYPOTHETICAL.search(text):state='reply'
    elif _POSITIVE.search(text) and (_SUCCESS.search(text) or _FINISHED.search(text)):state='complete'
    else:state='reply'
    return state,stamp,bool(end),prompt,active

class TurnStatus:
    def __init__(self):
        self.first=True
        self.process=None
        self.armed=False
        self.was_running=False
        self.before=None
        self.last=None
        self.proposal=None
        self.since=0
        self.samples=0
        self.state='idle'
        self.sent=threading.Event()
        self.last_time=None

    def step(self,kind,screen,native,process,now):
        if self.process!=process or (self.last_time is not None and now-self.last_time>25):
            self.first=True
        self.process=process
        self.last_time=now
        result,stamp,footer,prompt,active=task_signals(kind,screen,native)
        submitted=self.sent.is_set()
        if submitted:self.sent.clear()
        # First sight, reconnect, TUI restart, and a long sampling gap are baselines.
        if self.first:
            self.first=False
            self.before=stamp
            self.last=stamp
            self.armed=self.was_running=False
            self.proposal=None
            self.state='idle'
            submitted=False
        if submitted and not self.armed:
            self.before=self.last
            self.armed=True
            self.proposal=None
            self.state='checking'
        if active:
            if not self.armed:self.before=self.last
            self.armed=True
            if native in ('running','busy','working','processing','active'):self.was_running=True
        self.last=stamp
        if result in ('ask','blocked','busy','background','unclear'):
            self.proposal=None
            if result in ('blocked','background','ask'):
                # A cleared warning or disappearing job count isn't a new final answer.
                self.before=stamp
                self.armed=self.was_running=False
            self.state=result
            return self.state
        if not self.armed:
            if self.state in ('ask','background','blocked','unclear') or self.last!=self.before:
                self.state='idle'
                self.before=stamp
            return self.state
        # No completion on silence, a prompt by itself, a draft, or a prior turn's footer.
        ended=footer or (kind=='Claude' and self.was_running and native=='idle')
        if not prompt or not ended or stamp==self.before:
            self.proposal=None
            self.state='pending' if result=='pending' else 'checking'
            return self.state
        proposal=(stamp,result)
        if self.proposal!=proposal:
            self.proposal=proposal
            self.since=now
            self.samples=0
        self.samples+=1
        if self.samples<3 or now-self.since<3.8:
            self.state='pending' if result=='pending' else 'checking'
            return self.state
        self.proposal=None
        self.armed=self.was_running=False
        self.before=stamp
        self.state=result
        return result

def activity_identity(p,kind):
    # Use the pane's foreground process group. A directory name is not a session ID.
    with open('/proc/'+p['token'].rsplit(':',1)[1]+'/stat','rb') as f:
        pg=int(f.read(4096).rsplit(b')',1)[-1].split()[5])
    if pg<1:raise ValueError()
    with open('/proc/%d/stat'%pg,'rb') as f:
        start=f.read(4096).rsplit(b')',1)[-1].split()[19]
    native=''
    if kind=='Claude':
        path=os.path.join(HOME,'.claude','sessions',str(pg)+'.json')
        try:
            info=os.lstat(path)
            if stat.S_ISREG(info.st_mode) and info.st_uid==os.getuid() and info.st_size<65536:
                with open(path,'rb') as f:metadata=json.loads(f.read(65536))
                if str(metadata.get('pid'))==str(pg):
                    native=str(metadata.get('status','')).lower()
        except (OSError,ValueError,AttributeError):pass
    return (pg,start),native

class PaneMonitor:
    def __init__(self,window=0):
        self.window=window
        self.items={}
        self.lock=threading.Lock()
        self.wake=threading.Event()
        self.stopped=False
        self.thread=None
    def register(self,req):
        with self.lock:
            new={}
            for spec in req['items']:
                if spec.get('kind') not in ('Codex','Claude') or not re.fullmatch(r'%\d+',spec['pane']):continue
                key=spec['token']
                old=self.items.get(key)
                new[key]=old if old and old[0]==spec else (spec,TurnStatus())
            self.items=new
            if new and self.thread is None:
                self.thread=threading.Thread(target=self.loop,daemon=True)
                self.thread.start()
        self.wake.set()
        return True
    def submit(self,q):
        with self.lock:
            item=self.items.get(q['token'])
            if not item:return
            item[1].sent.set()
        self.wake.set()
    def loop(self):
        while not self.stopped:
            self.wake.clear()
            with self.lock:items=list(self.items.values())
            for spec,tracker in items:
                if self.stopped:return
                try:
                    p=check(spec)
                    if p['cmd']!=spec['command'] or p['mode']:raise ValueError()
                    ident,native=activity_identity(p,spec['kind'])
                    view=run('capture-pane','-p','-t',p['id'])[-32000:]
                    state=tracker.step(spec['kind'],view,native,ident,time.monotonic())
                except Exception:
                    tracker.first=True
                    state='unknown'
                if getattr(tracker,'reported',None)!=state:
                    with self.lock:
                        if self.items.get(spec['token'],(None,None))[1] is not tracker:continue
                    try:emit(dict(id=self.window,task=dict(key=spec['key'],state=state)))
                    except (BrokenPipeError,EOFError):return
                    tracker.reported=state
            self.wake.wait(2 if items else None)
    def stop(self):
        self.stopped=True
        self.wake.set()
        if self.thread:self.thread.join(timeout=1)

def submitted(q):
    for monitor in list(monitors.values()): monitor.submit(q)

# Installation is opt-in per SSH connection. Nothing runs or changes on discovery, and sudo is never used:
# root gets the system package, everyone else one official static binary in ~/.local/bin.
SYSTEM_PATH = '/usr/bin:/bin:/usr/sbin:/sbin'
PACKAGES = (
    ('apt-get', ('-y', '--no-remove', '--no-install-recommends', 'install', 'tmux')),
    ('dnf', ('-y', 'install', 'tmux')),
    ('yum', ('-y', 'install', 'tmux')),
    ('zypper', ('--non-interactive', 'install', 'tmux')),
    ('apk', ('add', 'tmux')),
    ('pacman', ('-S', '--noconfirm', '--needed', 'tmux')),
)
TMUX_BUILD = 'v3.8a/tmux-3.8a-linux-%s.tar.gz'
TMUX_BUILDS = {   # From github.com/tmux/tmux-builds. Update the version and both checksums together.
    'x86_64': ('x86_64', '246a351ab97115f5ed73b76e34cf483e7fdfbee36ba0b1d2ccac6b3210b59c20'),
    'aarch64': ('arm64', '8ded7724c932105d36caa6a3ba841f9dd4f31ae825c4c5e1edce8fd9a30ecca2'),
}
SETUP_GATE = threading.Lock()
setup_offer = None

def find_tmux(login=False):
    binary = shutil.which('tmux') or shutil.which('tmux',path=os.path.join(HOME,'.local','bin')+':/usr/local/bin:/opt/homebrew/bin:'+SYSTEM_PATH)
    if not binary and login:
        binary = shutil.which(login_which('tmux') or 'tmux')
    if binary:
        TMUX[0] = binary
    return bool(binary)

HAS_TMUX=find_tmux(login=True)

def package_command():
    # Only absolute system paths and fixed arguments, never a client-supplied command.
    if os.geteuid(): return None
    for name,args in PACKAGES:
        program=shutil.which(name,path=SYSTEM_PATH)
        if program: return [program,*args]
    return None

def offer_install(package=True):
    global setup_offer
    args=package_command() if package else None
    build=TMUX_BUILDS.get(platform.machine()) if platform.system()=='Linux' else None
    setup_offer=None
    if args or build:
        setup_offer=dict(ticket=uuid.uuid4().hex,command=' '.join(args or ()),download='' if args else TMUX_BUILD%build[0])
    return setup_offer

def install_package(args):
    # Only the UI wait expires. Never kill a package manager mid-transaction.
    def step(command):
        return subprocess.run(command,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,
                              cwd='/',env=dict(os.environ,DEBIAN_FRONTEND='noninteractive',LC_ALL='C'))
    p=step(args)
    if p.returncode and args[0].endswith('/apt-get') and re.search(rb'unable to locate|no installation candidate|(?:unable|failed) to fetch',p.stderr,re.I):
        # Fresh cloud images ship without a package index.
        step([args[0],'update'])
        p=step(args)
    return p

def install_build(data):
    """Unpack the official tmux, sent by the desktop app, after checking it byte for byte."""
    raw=base64.b64decode(data)
    if hashlib.sha256(raw).hexdigest()!=TMUX_BUILDS[platform.machine()][1]:
        raise ValueError(tr('下载的 tmux 校验不符，没有安装。','The downloaded tmux failed its checksum and was not installed.'))
    with tarfile.open(fileobj=io.BytesIO(raw)) as archive:
        program=archive.extractfile('tmux').read()
    folder=os.path.join(HOME,'.local','bin')
    os.makedirs(folder,exist_ok=True)
    handle,temp=tempfile.mkstemp(prefix='.tmux-',dir=folder)
    try:
        with os.fdopen(handle,'wb') as f: f.write(program)
        os.chmod(temp,0o755)
        subprocess.run([temp,'-V'],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=10,check=True)
        os.replace(temp,os.path.join(folder,'tmux'))
    finally:
        if os.path.exists(temp): os.unlink(temp)

def setup_tmux(q):
    global HAS_TMUX,setup_offer
    failure=''
    package=True
    if q['op']=='tmux-install':
        offer=setup_offer
        if not offer or q.get('confirmed') is not True or q.get('ticket')!=offer['ticket']:
            raise ValueError(tr('请重新检测后确认安装。','Check again and confirm the installation.'))
        setup_offer=None
        if not find_tmux():
            try:
                if offer['download']:
                    install_build(q['data'])
                else:
                    args=package_command()
                    if not args or ' '.join(args)!=offer['command']:
                        failure=tr('安装方式有变化，请重新确认。','The install command changed. Review it before confirming.')
                    elif install_package(args).returncode:
                        package=False
                        failure=tr('系统软件源没有装成功。','The system package manager could not install tmux.')
            except ValueError as error:
                failure=str(error)
            except (OSError,subprocess.SubprocessError):
                package=False
                failure=tr('没有装成功，请自行安装 tmux 或联系管理员。','Installation failed. Install tmux yourself or ask an administrator.')
    HAS_TMUX=find_tmux()
    if HAS_TMUX:
        setup_offer=None
        return dict(tmux=True,panes=panes())
    return dict(tmux=False,setup=offer_install(package),message=failure or tr(
        '仍未找到 tmux。请确认远端已安装，或联系管理员。','tmux is still missing. Check the server installation or ask your administrator.'))

def schedule_setup(q):
    if not SETUP_GATE.acquire(False):
        raise ValueError(tr('正在处理 tmux 设置，请稍候。','tmux setup is in progress.'))
    def work():
        try:
            emit(dict(id=q['id'],ok=True,value=setup_tmux(q)))
        except Exception as exc:
            emit(dict(id=q['id'],ok=False,error=str(exc)[:300]))
        finally:
            SETUP_GATE.release()
    threading.Thread(target=work,daemon=True).start()

# Slurm queries run on a separate worker so a slow controller cannot delay input.
HAS_SLURM=any(shutil.which(k) for k in ('squeue','sinfo','scontrol'))
SLURM_GATE=threading.Lock()
SLURM_CACHE={}
def scheduler(*args):
    env=os.environ.copy()
    for var in ('SQUEUE_FORMAT','SQUEUE_FORMAT2','SQUEUE_STATES','SQUEUE_USERS','SQUEUE_PARTITION','SINFO_FORMAT','SINFO_PARTITION','SINFO_STATES'):
        env.pop(var,None)
    env.update(LC_ALL='C',SLURM_TIME_FORMAT='standard')
    x=subprocess.run(args,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=7,env=env)
    if x.returncode:raise RuntimeError(x.stderr.decode('utf8','replace').strip()[:185] or tr('无法查询','Query failed.'))
    return x.stdout.decode('utf8','replace').split('\n')

def number(raw):
    return int(raw) if raw and re.fullmatch(r'[0-9]{1,14}',str(raw)) else None

def gres(value):
    # GresUsed includes parentheses with compressed GPU index ranges.
    value=re.sub(r'\([^)]*\)','',value or '')
    values=re.findall(r'(?:^|,)(?:gres/)?gpu(?::([^,:=]+))?[:=](\d+)(?=,|$)',value,re.I)
    if not values:return None,''
    types=[model.upper() for model,n in values if model]
    total=next((int(n) for model,n in values if not model),None)
    return total if total is not None else sum(int(n) for _,n in values),'/'.join(sorted(set(types)))

def enrich_jobs(jobs, rows):
    # squeue %b only covers per-node requests. Match both snapshots by job
    # and state so a just-started job never borrows a pending allocation.
    by_id={}
    for j in jobs:
        by_id.setdefault((j['id'],j['state']),[]).append(j)
    for row in rows:
        c=[x.strip() for x in row.split('|')]
        if len(c)!=7:continue
        jid,per_job,per_node,per_task,per_socket,tres,state=c
        for j in by_id.get((jid,state),[]):
            total,model=gres(tres)
            requested,kind=gres(per_job)
            per,per_kind=gres(per_node)
            if total is not None:
                j['gpu']=total
                j['gpuSource']='total'
            elif requested is not None:
                j['gpu']=requested
                j['gpuSource']='job'
            elif per is not None and j['count']:
                j['gpu']=per*j['count']
                j['gpuSource']='node'
            elif (j['gpu'] is None and 'cpu=' in tres and
                  not any('gpu' in t.lower() for t in c[1:6]+[j['request']])):
                # Some clusters omit GPU accounting even for exclusive jobs.
                # The client also checks the actual node type before calling this CPU-only.
                j['cpuRequest']=True
            j['model']=model or kind or per_kind or j['model'] or gres(per_task)[1] or gres(per_socket)[1]

def slurm_data():
    import pwd
    if not HAS_SLURM:return dict(available=False)
    user=pwd.getpwuid(os.getuid()).pw_name
    errors=[]
    def query(*args):
        try:return [s for s in scheduler(*args) if s.strip()]
        except (OSError,RuntimeError,subprocess.TimeoutExpired) as exc:
            errors.append(args[0]+' · '+str(exc)[:200]);return None
    parts={}
    for row in query('sinfo','-h','-o','%P|%a|%l|%F') or []:
        cols=row.split('|')
        if len(cols)!=4:continue
        name,avail,limit,counts=cols
        parts[name.rstrip('*')]=dict(name=name.rstrip('*'),default=name.endswith('*'),status=avail,limit=limit)
    detail=query('scontrol','-o','show','nodes') if shutil.which('scontrol') else None
    nodes={}
    ssh_node=None
    for row in detail or []:
        fields=dict(re.findall(r'(?:^| )([a-zA-Z0-9_]+)=(\S*)',row))
        key=fields.get('NodeName')
        if not key:continue
        if MACHINE in (key,fields.get('NodeHostName')):ssh_node=key
        total,model=gres(fields.get('Gres'))
        configured,kind=gres(fields.get('CfgTRES'))
        if total is None:total=configured
        if not model:model=kind
        used,_=gres(fields.get('AllocTRES'))
        if total is None and fields.get('Gres') in ('(null)','N/A',''):total=0
        nodes[key]=dict(name=key,parts=[x for x in fields.get('Partitions','').split(',') if x and x!='(null)'],
            state=fields.get('State','UNKNOWN'),model=model,gpu=total,used=used,
            cpus=number(fields.get('CPUTot')),allocated=number(fields.get('CPUAlloc')),
            mem=number(fields.get('RealMemory')),allocatedMem=number(fields.get('AllocMem')))
    # NodeList repeats across partitions. Count the physical node just once.
    grid=query('sinfo','-N','-h','-O','NodeList:160|,Partition:160|,Gres:200|,GresUsed:400|,StateLong:60|,CPUsState:90|,Memory:32|,AllocMem:32')
    if grid is None and detail is not None:
        grid=query('sinfo','-N','-h','-O','NodeList:160|,Gres:200|,GresUsed:400')
    for row in grid or []:
        cols=[x.strip() for x in row.split('|')]
        if len(cols)==8:
            key,part,cap,taken,state,cpu,mem,alloc=cols
            part=part.rstrip('*')
            n=nodes.setdefault(key,dict(name=key,parts=[],state=state.upper(),cpus=number(cpu.split('/')[-1]),
                    allocated=number(cpu.split('/')[0]),mem=number(mem),allocatedMem=number(alloc),
                    gpu=0 if cap=='(null)' else None,used=None,model=''))
            if part and part not in n['parts']:n['parts'].append(part)
        elif len(cols)==3 and cols[0] in nodes:
            key,cap,taken=cols
            n=nodes[key]
        else:continue
        total,model=gres(cap)
        used,_=gres(taken)
        if total is not None:n['gpu']=total
        if model:n['model']=model
        if used is not None:n['used']=used
    for n in nodes.values():
        if n['gpu']==0:
            if n['used']:n['gpu']=None
            else:n['used']=0
        if n['gpu'] is not None and n['used'] is not None and n['used']>n['gpu']:n['used']=None
        for key in n['parts']:parts.setdefault(key,dict(name=key,status='',limit=''))
    sep='\x1f'
    format_string=sep.join(('%i','%P','%T','%N','%M','%l','%D','%C','%b','%S','%V','%r','%u','%U','%q','%j'))
    rows=query('squeue','-h','-o',format_string)
    jobs=[]
    if rows is not None:
        for row in rows:
            col=row.split(sep,15)
            if len(col)!=16:continue
            jid,part,state,hosts,runtime,limit,count,cpus,resources,start,submit,reason,owner,uid,qos,name=col
            gpu,model=gres(resources)
            count=number(count)
            job=dict(id=jid,part=part,state=state,nodes=hosts[:512],elapsed=runtime,limit=limit,count=count,
                cpu=number(cpus),gpu=gpu*count if gpu is not None and count else None,model=model,request=resources[:90],
                start=start,submit=submit,reason=reason[:180],owner=owner,mine=uid==str(os.getuid()) or owner==user,
                qos=qos,name=name[:190])
            jobs.append(job)
            if gpu is not None:job['gpuSource']='node'
        if rows and not jobs:
            errors.append(tr('squeue · 当前版本不支持所需的队列格式。','squeue · This version does not support the required queue format.'))
            rows=None
    limit=8000
    if len(jobs)>limit:
        jobs=sorted(jobs,key=lambda j:not j['mine'])[:limit]
        errors.append(tr('作业过多，仅统计前 8000 条，优先显示我的任务。','Only the first 8,000 jobs are counted, with your jobs listed first.'))
    if jobs:
        extra=query('squeue','-h','-O','JobID:160|,tres-per-job:128|,tres-per-node:128|,tres-per-task:128|,tres-per-socket:90|,tres-alloc:320|,State:28')
        enrich_jobs(jobs,extra or [])
    if len(nodes)>4000:errors.append(tr('节点过多，仅统计前 4000 台。','Only the first 4,000 nodes are counted.'))
    return dict(available=True,user=user,host=MACHINE,sshNode=ssh_node,at=int(time.time()),timeZone=time.strftime('%Z'),errors=errors,
        hasJobs=rows is not None,hasNodes=detail is not None or grid is not None,parts=list(parts.values()),
        nodes=list(nodes.values())[:4000],jobs=jobs)

def schedule_snapshot(q):
    def collect():
        try:
            with SLURM_GATE:
                if time.monotonic()-SLURM_CACHE.get('fetched',-100)<8:
                    data=SLURM_CACHE['data']
                else:
                    data=slurm_data()
                    SLURM_CACHE.update(data=data,fetched=time.monotonic())
            emit(dict(id=q['id'],ok=True,value=data))
        except Exception as exc:
            emit(dict(id=q['id'],ok=False,error=str(exc)[:300]))
    threading.Thread(target=collect,daemon=True).start()

def manage(q):
    p=check(q)
    sid=q['sid']
    if not re.fullmatch(r'\$\d+',sid):raise ValueError(tr('无效的会话 ID。','Invalid session ID.'))
    found=run('list-panes','-s','-t',sid,'-F','#{session_id}\t#{session_name}\t#{pane_id}\t#{window_id}').splitlines()
    windows=[line.split('\t')[-1] for line in found if line.startswith(sid+'\t'+q['session']+'\t'+p['id']+'\t')]
    if not windows or not re.fullmatch(r'@\d+',windows[0]):raise ValueError(tr('目标已改变，请刷新会话列表。','The target changed. Refresh the session list.'))
    wid=windows[0]
    action=q['action']
    if action in ('session-name','window-name'):
        name=q['name'].strip()
        if not re.fullmatch(r'[\w-]{1,60}',name):raise ValueError(tr('名称仅支持汉字、字母、数字、下划线和短横线。','Use 1–60 letters, digits, underscores or hyphens.'))
        run('rename-session' if action=='session-name' else 'rename-window','-t',sid if action=='session-name' else wid,name)
    elif action in ('horizontal','vertical'):
        return run('split-window','-d','-h' if action=='horizontal' else '-v','-P','-F','#{pane_id}','-t',p['id'],'-c',p['path'],SHELL).strip()
    elif action in ('end-session','end-window','end-pane'):
        if q.get('confirm')!=q['session']:raise ValueError(tr('请输入完整会话名。','Enter the full session name.'))
        if action=='end-window' and len({x.split('\t')[-1] for x in found})<2:raise ValueError(tr('这是最后一个窗口，请从会话菜单结束整个会话。','This is the last window. Use the session menu to end the entire session.'))
        if action=='end-pane' and sum(line.endswith('\t'+wid) for line in found)<2:raise ValueError(tr('这是窗口的最后一个窗格，请使用结束窗口。','This is the last pane in the window. End the window instead.'))
        if action=='end-session':run('kill-session','-t',sid)
        elif action=='end-window':run('kill-window','-t',wid)
        else:run('kill-pane','-t',p['id'])
    else:raise ValueError(tr('不支持的操作。','Unsupported operation.'))
    return True

def rpc(q):
    op = q['op']
    if op=='hello': return hello()
    if op=='leave': return leave(window(q))
    if op=='monitor':
        key=window(q)
        if key not in monitors: monitors[key]=PaneMonitor(key)
        return monitors[key].register(q)
    if op=='manage':return manage(q)
    if op=='list': return panes()
    if op=='shell': return add_shell(q)
    if op=='watch':
        key=window(q)
        stop_view(key)
        check(q)
        observers[key]=TerminalView(q)
        return True
    if op=='unwatch':
        key=window(q)
        if key in observers and observers[key].request['stream']==q['stream']: stop_view(key)
        return True
    if op=='scrollback':return scrollback(q)
    if op=='wheel':return terminal_wheel(q)
    if op=='input':
        value=terminal_input(q)
        if '\r' in q['data']:submitted(q)
        return value
    if op=='snapshot': return snapshot(q)
    if op=='transcript': return transcript(q)
    if op=='command': return edit_command(q)
    if op=='menu-key':
        sent=menu_key(q)
        if sent and q.get('key')=='Enter':submitted(q)
        return sent
    if op=='send':
        value=send_text(q)
        if q.get('submit'):submitted(q)
        return value
    if op=='key':
        if q['key'] not in KEYS: raise ValueError(tr('不支持的按键','Unsupported key.'))
        if q['key']=='Enter':typing_done(q['pane'])
        p=check(q,True)
        run('send-keys','-t',p['id'],q['key'])
        if q['key']=='Enter':submitted(q)
        return True
    if op=='files': return listing(q)
    if op=='file-change': return change_file(q)
    if op=='handoff': return handoff(q)
    if op=='preview': return preview_file(q)
    if op=='create':
        name = q['name'].strip()
        if not re.fullmatch(r'[\w-]{1,60}',name): raise ValueError(tr('会话名仅支持字母、汉字、数字、下划线和短横线。','Session names must contain 1–60 letters, digits, underscores or hyphens.'))
        launch = q['launch']
        cwd = resolve(q['path'] or HOME)
        if not os.path.isdir(cwd): raise ValueError(tr('工作目录不存在','The working directory does not exist.'))
        args=['-s',name,'-c',cwd,'-x','150','-y','42']
        if launch!='bash': args.append(launch_command(launch,q.get('first')))
        return new_session(*args)
    return transfer(q)

def shutdown(*args):
    raise SystemExit()

def hello():
    # A tmux problem must not take down file access and the cluster dashboard.
    notice=''
    try: current=panes()
    except Exception as error: current,notice=[],str(error)[:300]
    return dict(host=MACHINE, home=HOME, panes=current, sampledAt=int(time.time()),tmux=HAS_TMUX,
                setup=None if HAS_TMUX else setup_offer or offer_install(),slurm=HAS_SLURM,notice=notice)

def serve():
    emit(dict(ready=True,**hello()))
    for line in sys.stdin.buffer:
        q = {}
        try:
            q = json.loads(line)
            if q.get('op') in ('tmux-check','tmux-install'):
                schedule_setup(q)
                continue
            if q.get('op')=='slurm':
                schedule_snapshot(q)
                continue
            if q.get('op')=='handoff' and q.get('action') in SLOW:
                schedule_handoff(q)
                continue
            value = rpc(q)
            emit(dict(id=q['id'],ok=True,value=value))
        except (BrokenPipeError,EOFError):
            break
        except Exception as error:
            if q.get('op') in ('write','finish','read'): cancel(q['key'])
            emit(dict(id=q.get('id'),ok=False,error=str(error)[:500]))
if __name__=='__main__':
    signal.signal(signal.SIGHUP,shutdown)
    signal.signal(signal.SIGTERM,shutdown)
    try:
        serve()
    finally:
        for key in set(observers)|set(monitors): leave(key)
        for key in list(uploads)+list(downloads): cancel(key)
