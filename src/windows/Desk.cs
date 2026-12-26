using System;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Pipes;
using System.Net;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle(App.ProductName)]
[assembly: AssemblyProduct(App.ProductName)]
[assembly: AssemblyDescription("Workspace for remote coding agents and GPU jobs")]
[assembly: AssemblyVersion("0.3.0.0")]
[assembly: AssemblyFileVersion("0.3.0.0")]

static class App {
    public const string ProductName = "TmuxLens";
    // The home page sets the language before requesting profiles or connecting.
    public static volatile bool English = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName != "zh";
    public static string Tr(string zh, string en) { return English ? en : zh; }
    public static readonly string Root = DataRoot(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
    static string DataRoot(string local) {
        string custom = Environment.GetEnvironmentVariable("TMUXLENS_DATA");
        if (!String.IsNullOrEmpty(custom)) return Path.GetFullPath(custom);
        // Reuse a pre-rename installation in place, including its WebView2 profile.
        // Never copy a live browser database or overwrite a newer profile.
        string current = Path.Combine(local, ProductName);
        string legacy = Path.Combine(local, "PaneDesk");
        if (!Directory.Exists(current) && (File.Exists(Path.Combine(legacy, "connections.json")) ||
            Directory.Exists(Path.Combine(legacy, "Browser", "EBWebView")))) return legacy;
        return current;
    }
    public static byte[] Bytes(string key) {
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(key))
        using (MemoryStream b = new MemoryStream()) { s.CopyTo(b); return b.ToArray(); }
    }
    public static string Asset(string key) { return Encoding.UTF8.GetString(Bytes(key)); }
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [STAThread] static int Main(string[] args) {
        string pipe = Environment.GetEnvironmentVariable(Connection.PipeVariable);
        if (!String.IsNullOrEmpty(pipe) && args.Length > 0) return Askpass(pipe, String.Join(" ", args));
        try {
            try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
            AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs e) {
                string name = new AssemblyName(e.Name).Name;
                if (name == "Microsoft.Web.WebView2.Core" || name == "Microsoft.Web.WebView2.WinForms")
                    return Assembly.Load(Bytes(name + ".dll"));
                return null;
            };
            Directory.CreateDirectory(Root);
            string runtime = Path.Combine(Root, "WebView2-1.0.4402.50");
            Directory.CreateDirectory(runtime);
            string loader = Path.Combine(runtime, "WebView2Loader.dll");
            byte[] expected = Bytes("WebView2Loader.dll");
            if (!File.Exists(loader) || !System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(loader),expected)) {
                string temp = loader + "." + Guid.NewGuid().ToString("N");
                try {
                    File.WriteAllBytes(temp,expected);
                    if (File.Exists(loader)) File.Replace(temp,loader,null);
                    else File.Move(temp,loader);
                } finally { if (File.Exists(temp)) File.Delete(temp); }
            }
            Run(runtime);
            // A helper may need a moment to notice that its window is gone.
            if (askInUse != null) askInUse.Dispose();
            for (int i = 0; askFolder != null && i < 15 && !RemoveCopy(askFolder); i++) Thread.Sleep(100);
            return 0;
        } catch (Exception e) { MessageBox.Show(e.GetBaseException().Message, ProductName+" · 启动失败 / Startup failed"); return 1; }
    }
    static string askFolder;
    static FileStream askInUse;
    static bool RemoveCopy(string folder) {
        try { File.Delete(Path.Combine(folder, "TmuxLens.exe")); Directory.Delete(folder); return true; }
        catch (IOException) { return false; } catch (UnauthorizedAccessException) { return false; }
    }
    // A crash or a power cut leaves the copy behind. Only this user's own are removed, and
    // another running window holds its copy open, so that one stays.
    static void RemoveOldCopies(string parent, SecurityIdentifier me) {
        try {
            foreach (string old in Directory.GetDirectories(parent, "TmuxLens-*")) {
                try {
                    if (Regex.IsMatch(Path.GetFileName(old), "^TmuxLens-[0-9a-f]{32}$") &&
                        Directory.GetCreationTimeUtc(old) < DateTime.UtcNow.AddMinutes(-1) &&
                        me.Equals(Directory.GetAccessControl(old, AccessControlSections.Owner).GetOwner(typeof(SecurityIdentifier)))) RemoveCopy(old);
                } catch (Exception) { }
            }
        } catch (Exception) { }
    }
    static bool Ascii(string path) { return !Regex.IsMatch(path, @"[^\x20-\x7e]"); }
    // Windows OpenSSH cannot start a helper from a folder with Chinese or accented letters.
    // Lend it a temporary copy that only this user can touch.
    public static string AskProgram() {
        string self = Application.ExecutablePath;
        if (Ascii(self)) return self;
        if (askFolder == null) {
            string parent = Ascii(Root) ? Root : Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
            string folder = Path.Combine(parent, "TmuxLens-" + Guid.NewGuid().ToString("N"));
            string copy = Path.Combine(folder, "TmuxLens.exe");
            SecurityIdentifier me = WindowsIdentity.GetCurrent().User;
            RemoveOldCopies(parent, me);
            var acl = new DirectorySecurity();
            acl.SetAccessRuleProtection(true, false);
            acl.AddAccessRule(new FileSystemAccessRule(me, FileSystemRights.FullControl,
                InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
            Directory.CreateDirectory(folder, acl);
            File.Copy(self, copy);
            askInUse = new FileStream(copy, FileMode.Open, FileAccess.Read, FileShare.Read);
            askFolder = folder;
        }
        return Path.Combine(askFolder, "TmuxLens.exe");
    }
    // ssh.exe starts this program again (SSH_ASKPASS) when it needs a password, a code or
    // approval for a new host key. The main window answers through a private pipe.
    static int Askpass(string pipe, string prompt) {
        if (Environment.GetEnvironmentVariable("SSH_ASKPASS_PROMPT") == "none") return 0;
        try {
            using (var client = new NamedPipeClientStream(".", pipe, PipeDirection.InOut)) {
                client.Connect(8000);
                var writer = new BinaryWriter(client, Encoding.UTF8);
                writer.Write(prompt);
                writer.Flush();
                byte[] answer = new UTF8Encoding(false).GetBytes(new BinaryReader(client, Encoding.UTF8).ReadString() + "\n");
                using (Stream output = Console.OpenStandardOutput()) output.Write(answer, 0, answer.Length);
                return 0;
            }
        } catch { return 1; }
    }
    [MethodImpl(MethodImplOptions.NoInlining)] static void Run(string runtime) {
        CoreWebView2Environment.SetLoaderDllFolderPath(runtime);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Desk());
    }
}

// Uses whatever OpenSSH the PC already has: Windows, a separate install, or Git for Windows.
static class OpenSsh {
    static IEnumerable<string> Candidates() {
        yield return Path.Combine(Environment.SystemDirectory,"OpenSSH","ssh.exe");
        string programs=Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        yield return Path.Combine(programs,"OpenSSH","ssh.exe");
        foreach(string hive in new[]{"HKEY_LOCAL_MACHINE","HKEY_CURRENT_USER"}) {
            string git=Microsoft.Win32.Registry.GetValue(hive+@"\SOFTWARE\GitForWindows","InstallPath",null) as string;
            if(!String.IsNullOrEmpty(git)) yield return Path.Combine(git,"usr","bin","ssh.exe");
        }
        yield return Path.Combine(programs,"Git","usr","bin","ssh.exe");
    }
    // SSH_ASKPASS_REQUIRE arrived in OpenSSH 8.4. Git's build carries no version and is newer.
    static bool Modern(string path) {
        var v=FileVersionInfo.GetVersionInfo(path);
        return v.FileMajorPart==0 || v.FileMajorPart>8 || v.FileMajorPart==8 && v.FileMinorPart>=4;
    }
    public static string Find(out bool modern) {
        string old=null;
        foreach(string path in Candidates()) {
            if(!File.Exists(path)) continue;
            if(Modern(path)) { modern=true; return path; }
            if(old==null) old=path;
        }
        modern=false;
        return old;
    }
    // Join remote.sh into one argument that any login shell passes to sh unchanged.
    public static string Bootstrap() {
        var lines=new List<string>();
        foreach(string line in App.Asset("remote.sh").Split('\n')) {
            string s=line.Trim();
            if(s.Length>0&&!s.StartsWith("#")) lines.Add(s);
        }
        return "sh -c '"+String.Join(" ",lines)+"'";
    }
    public static string Quote(string argument) { return "\""+argument.Replace("\"","\\\"")+"\""; }
}

// A separate job owns only the OpenSSH process tree created for this window.
sealed class Connection : IDisposable {
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string name);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll")] static extern bool TerminateJobObject(IntPtr job,uint exit);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    readonly Process proc = new Process();
    readonly BlockingCollection<string> queue = new BlockingCollection<string>(64);
    readonly StringBuilder errors = new StringBuilder();
    IntPtr job;
    int closed;
    public const string PipeVariable = "TMUXLENS_PIPE";
    static int serial;
    readonly ManualResetEvent stop = new ManualResetEvent(false);
    readonly Dictionary<string,string> typed = new Dictionary<string,string>();
    volatile TaskCompletionSource<string> reply;
    volatile int question;
    // Remembered answers live in this process only, so a dropped connection can come back by itself.
    public void Start(string destinationArgs, bool quiet, Dictionary<string,string> remembered,
                      Action<string> receive, Action<string> ended, Action<int,string,bool> ask) {
        bool modern;
        string ssh = OpenSsh.Find(out modern);
        if (ssh == null) throw new FileNotFoundException(App.Tr("这台电脑没有 ssh 命令。请在 Windows「设置 › 系统 › 可选功能」里添加 OpenSSH 客户端，或安装 Git for Windows。",
            "This PC has no ssh command. Add OpenSSH Client in Windows Settings › System › Optional features, or install Git for Windows."));
        // Neutralize config entries meant for interactive logins or copied from Linux.
        // No ConnectTimeout: with it, Windows OpenSSH gives up on a dead IPv6 address instead of trying IPv4.
        string args = "-T -x -C -o BatchMode=" + (modern?"no":"yes") + " -o ServerAliveInterval=15 -o ServerAliveCountMax=3"
            + " -o RemoteCommand=none -o ClearAllForwardings=yes -o ControlMaster=no -o ControlPath=none "
            + destinationArgs + " " + OpenSsh.Quote(OpenSsh.Bootstrap());
        proc.StartInfo = new ProcessStartInfo(ssh,args) {
            UseShellExecute=false, CreateNoWindow=true, RedirectStandardInput=true,
            RedirectStandardError=true, RedirectStandardOutput=true,
            StandardOutputEncoding=Encoding.UTF8, StandardErrorEncoding=Encoding.UTF8
        };
        if (modern) {
            string pipe = "TmuxLens-" + Guid.NewGuid().ToString("N");
            proc.StartInfo.EnvironmentVariables["SSH_ASKPASS"] = App.AskProgram();
            proc.StartInfo.EnvironmentVariables["SSH_ASKPASS_REQUIRE"] = "force";
            proc.StartInfo.EnvironmentVariables[PipeVariable] = pipe;
            Task.Factory.StartNew(delegate { Answer(pipe,quiet,remembered,ended,ask); },TaskCreationOptions.LongRunning);
        }
        proc.ErrorDataReceived += delegate(object sender,DataReceivedEventArgs a) {
            if (a.Data != null) lock(errors) {
                errors.AppendLine(a.Data);
                if (errors.Length > 2200) errors.Remove(0,errors.Length-2200);
            }
        };
        proc.Start();
        job = CreateJobObject(IntPtr.Zero,null);
        if (job != IntPtr.Zero && !AssignProcessToJobObject(job,proc.Handle)) {
            CloseHandle(job); job=IntPtr.Zero;
        }
        proc.BeginErrorReadLine();
        // Only send a fixed language flag in the in-memory bridge, never shell arguments.
        byte[] bridge = App.English ? Encoding.UTF8.GetBytes("TMUXLENS_EN=True\n"+App.Asset("bridge.py")) : App.Bytes("bridge.py");
        queue.Add(Convert.ToBase64String(bridge));
        Task.Factory.StartNew(delegate {
            try {
                using (StreamWriter writer = new StreamWriter(proc.StandardInput.BaseStream,new UTF8Encoding(false))) {
                    writer.AutoFlush=true;
                    writer.NewLine="\n";
                    foreach (string item in queue.GetConsumingEnumerable()) writer.WriteLine(item);
                }
            } catch (Exception ex) { if (closed==0) ended(ex.Message); }
        },TaskCreationOptions.LongRunning);
        Task.Factory.StartNew(delegate {
            try {
                string line;
                while (closed==0 && (line=proc.StandardOutput.ReadLine())!=null) {
                    if (line.StartsWith("{\"ready\":true")) {
                        lock(remembered) foreach (var pair in typed) remembered[pair.Key]=pair.Value;
                        // A mistyped password must not be reported as the reason for a later disconnect.
                        lock(errors) errors.Length=0;
                    }
                    if (line.StartsWith("{\"ready\":") || line.StartsWith("{\"id\":")) receive(line);
                }
                if (closed==0) {
                    proc.WaitForExit(600);
                    string error;
                    lock(errors) error=errors.ToString().Trim();
                    if (!modern && Regex.IsMatch(error,"permission denied|host key verification failed",RegexOptions.IgnoreCase))
                        error += App.Tr("\n\n这台电脑的 OpenSSH 版本较旧，无法弹窗询问密码。请更新 Windows，或安装 Git for Windows。","\n\nThe OpenSSH client on this PC is too old to ask for a password in a window. Update Windows or install Git for Windows.");
                    ended(error.Length>0 ? error : App.Tr("SSH 连接已关闭。","The SSH connection closed."));
                }
            } catch (Exception e) { if (closed==0) ended(e.Message); }
        },TaskCreationOptions.LongRunning);
    }
    void Answer(string pipe,bool quiet,Dictionary<string,string> remembered,Action<string> ended,Action<int,string,bool> ask) {
        var seen = new HashSet<string>();
        var access = new PipeSecurity();
        access.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,PipeAccessRights.FullControl,AccessControlType.Allow));
        try {
            using (var server = new NamedPipeServerStream(pipe,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,4096,4096,access))
            while (closed==0) {
                var waiting = server.BeginWaitForConnection(null,null);
                if (WaitHandle.WaitAny(new[]{waiting.AsyncWaitHandle,stop})!=0) return;
                try {
                    server.EndWaitForConnection(waiting);
                    string prompt = new BinaryReader(server,Encoding.UTF8).ReadString(), answer = null;
                    bool login = Regex.IsMatch(prompt,"password|密码",RegexOptions.IgnoreCase) && !Regex.IsMatch(prompt,"one-time|otp|code|token|passcode",RegexOptions.IgnoreCase);
                    bool keep = login || Regex.IsMatch(prompt,"passphrase",RegexOptions.IgnoreCase);
                    // The same question twice means that the previous answer was rejected.
                    bool again = !seen.Add(prompt);
                    lock (remembered) {
                        if (again) remembered.Remove(prompt);
                        else if (keep) remembered.TryGetValue(prompt,out answer);
                    }
                    if (answer==null) {
                        if (quiet) { ended(App.Tr("需要重新登录，请点「重新连接」。","Sign in again to continue. Select Reconnect.")); return; }
                        var next = new TaskCompletionSource<string>();
                        reply = next;
                        question = Interlocked.Increment(ref serial);
                        ask(question,prompt,again);
                        if (WaitHandle.WaitAny(new[]{((IAsyncResult)next.Task).AsyncWaitHandle,stop})!=0) return;
                        answer = next.Task.Result;
                    }
                    if (keep) typed[prompt] = answer;
                    new BinaryWriter(server,Encoding.UTF8).Write(answer);
                    server.WaitForPipeDrain();
                } catch (IOException) { }
                try { server.Disconnect(); } catch (InvalidOperationException) { }
            }
        } catch (Exception e) { if (closed==0) ended(e.Message); }
    }
    public void Reply(int id,string text) {
        var waiting = reply;
        if (waiting!=null && id==question) waiting.TrySetResult(text);
    }
    public void Request(string line) {
        if (closed!=0 || !queue.TryAdd(line)) throw new IOException(App.Tr("SSH 未连接或请求过多，请稍后重试。","SSH is disconnected or busy. Try again shortly."));
    }
    public void Dispose() {
        if (Interlocked.Exchange(ref closed,1)!=0) return;
        stop.Set();
        queue.CompleteAdding();
        Task.Run(delegate {
            try { if(!proc.WaitForExit(1200) && job==IntPtr.Zero) proc.Kill(); } catch { }
            if(job!=IntPtr.Zero) { TerminateJobObject(job,0); CloseHandle(job); }
            try { proc.Dispose(); } catch { }
        });
    }
}

// WebView2 cannot render its own setup prompt. Share the same pixel art with
// the native bootstrap UI, including its error and in-progress states.
sealed class RuntimeBanner : Panel {
    public enum Pose { Failed=2, Setup=6, Installing=7 }
    readonly Bitmap sprite;
    public RuntimeBanner(Pose pose, string title) {
        Height=104;
        BackColor=pose==Pose.Failed ? Color.FromArgb(255,237,228) : Color.FromArgb(229,246,236);
        using(var stream=new MemoryStream(App.Bytes("connection.png")))
        using(var sheet=new Bitmap(stream))
            sprite=sheet.Clone(new Rectangle((int)pose*80,0,80,80),System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        Controls.Add(new Label{Dock=DockStyle.Fill,Padding=new Padding(104,0,14,0),
            ForeColor=Color.FromArgb(24,53,45),TextAlign=ContentAlignment.MiddleLeft,
            Font=new Font("Segoe UI",13,FontStyle.Bold),Text=title,UseMnemonic=false,BackColor=Color.Transparent});
    }
    protected override void OnPaintBackground(PaintEventArgs e) {
        base.OnPaintBackground(e);
        int size=Height*80/104;
        e.Graphics.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
        e.Graphics.PixelOffsetMode=System.Drawing.Drawing2D.PixelOffsetMode.Half;
        e.Graphics.DrawImage(sprite,new Rectangle((Height-size)/2,(Height-size)/2,size,size));
    }
    protected override void Dispose(bool disposing) {
        if(disposing && sprite!=null)sprite.Dispose();
        base.Dispose(disposing);
    }
    public static bool Prompt(Form owner,string error=null) {
        bool failed=error!=null;
        using(var box=new Form{Text=App.ProductName,ShowInTaskbar=false,ShowIcon=false,
            StartPosition=FormStartPosition.CenterParent,FormBorderStyle=FormBorderStyle.FixedDialog,
            MinimizeBox=false,MaximizeBox=false,BackColor=Color.White,Font=new Font("Segoe UI",10),
            AutoScaleMode=AutoScaleMode.Dpi,AutoScaleDimensions=new SizeF(96,96),ClientSize=new Size(484,failed?346:296)}) {
            var header=new RuntimeBanner(failed?Pose.Failed:Pose.Setup,failed?
                App.Tr("无法加载窗口","Could not load window"):App.Tr("需要安装 WebView2","WebView2 required")){Dock=DockStyle.Top};
            var body=new TextBox{ReadOnly=true,Multiline=true,BorderStyle=BorderStyle.None,BackColor=Color.White,
                ForeColor=Color.FromArgb(52,78,69),Location=new Point(24,122),Width=436,Height=failed?147:97,
                ScrollBars=failed?ScrollBars.Vertical:ScrollBars.None,TabStop=failed,Text=(error??App.Tr(
                "这台电脑缺少显示界面所需的微软 WebView2 运行库。\n\n确认后将从微软官网下载约 2 MB 的安装程序，由它获取其余组件。通常无需管理员权限。",
                "This PC needs the Microsoft WebView2 Runtime to display TmuxLens.\n\nDownload the 2 MB installer from Microsoft? It fetches the remaining components and usually needs no administrator rights.")).Replace("\r","").Replace("\n","\r\n")};
            var ok=new Button{Text=failed?App.Tr("关闭","Close"):App.Tr("下载并安装","Download and install"),
                Location=new Point(282,box.ClientSize.Height-58),Size=new Size(178,37),
                BackColor=Color.FromArgb(8,113,83),ForeColor=Color.White,FlatStyle=FlatStyle.Flat,
                DialogResult=failed?DialogResult.Cancel:DialogResult.OK};
            ok.FlatAppearance.BorderSize=0;
            box.Controls.AddRange(new Control[]{header,body,ok});
            if(!failed) {
                var cancel=new Button{Text=App.Tr("取消","Cancel"),Location=new Point(175,ok.Top),
                    Size=new Size(96,37),FlatStyle=FlatStyle.Flat,DialogResult=DialogResult.Cancel};
                cancel.FlatAppearance.BorderColor=Color.FromArgb(189,212,202);
                box.Controls.Add(cancel);box.CancelButton=cancel;
                box.ActiveControl=cancel;
            } else {box.CancelButton=ok;box.ActiveControl=ok;}
            return box.ShowDialog(owner)==DialogResult.OK;
        }
    }
}

sealed class Desk : Form {
    // Keep the embedded page origin stable for localStorage (language, recent panes, stars).
    const string Page = "https://panedesk.invalid/";
    readonly WebView2 browser = new WebView2();
    readonly JavaScriptSerializer json = new JavaScriptSerializer{MaxJsonLength=16000000};
    readonly Dictionary<string, Connection> connections = new Dictionary<string, Connection>();
    readonly Dictionary<string, Dictionary<string,string>> remembered = new Dictionary<string, Dictionary<string,string>>();
    FileStream output;
    string destination, partial, downloadKey;
    long expectedBytes;
    public Desk() {
        Text=App.ProductName;
        // ExtractAssociatedIcon rejects network paths such as \\nas\tools\TmuxLens.exe.
        try { Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch(ArgumentException) { }
        BackColor=Color.FromArgb(247,249,249);
        StartPosition=FormStartPosition.CenterScreen;
        AutoScaleMode=AutoScaleMode.Dpi;
        AutoScaleDimensions=new SizeF(96,96);
        float scale;
        // CreateGraphics creates the window handle and centers the initial 300x300 form.
        // Use that monitor's DPI and work area, then center the final size before showing it.
        using (var g=CreateGraphics()) scale=g.DpiX/96f;
        var area=Screen.FromHandle(Handle).WorkingArea;
        MinimumSize=new Size(Math.Min((int)(770*scale),area.Width),Math.Min((int)(510*scale),area.Height));
        Size=new Size(Math.Min((int)(1360*scale),(int)(area.Width*.92)), Math.Min((int)(890*scale),(int)(area.Height*.91)));
        Location=new Point(area.Left+(area.Width-Width)/2,area.Top+(area.Height-Height)/2);
        browser.Dock=DockStyle.Fill;
        browser.DefaultBackgroundColor=BackColor;
        Controls.Add(browser);
        Shown += Init;
        FormClosed += delegate { foreach(var key in new List<string>(connections.Keys)) Disconnect(key); CancelSave(); };
    }
    // Windows 11 and updated Windows 10 include WebView2. Offer Microsoft's small installer elsewhere.
    async Task InstallWebView() {
        const string site="https://developer.microsoft.com/microsoft-edge/webview2/";
        var note=new Panel{Dock=DockStyle.Fill,BackColor=BackColor};
        var banner=new RuntimeBanner(RuntimeBanner.Pose.Installing,
            App.Tr("正在安装 WebView2，通常需要一两分钟…","Installing WebView2. This usually takes a minute or two…"));
        float scale;
        using(var g=CreateGraphics())scale=g.DpiX/96f;
        banner.Width=504;banner.Scale(new SizeF(scale,scale));
        note.Controls.Add(banner);
        note.Resize+=delegate { banner.Location=new Point((note.Width-banner.Width)/2,(note.Height-banner.Height)/2); };
        Controls.Add(note);
        note.BringToFront();
        string setup=Path.Combine(App.Root,"MicrosoftEdgeWebview2Setup.exe");
        try {
            ServicePointManager.SecurityProtocol|=SecurityProtocolType.Tls12;
            using(var web=new WebClient()) await web.DownloadFileTaskAsync("https://go.microsoft.com/fwlink/p/?LinkId=2124703",setup);
            using(var p=Process.Start(new ProcessStartInfo(setup,"/silent /install"){UseShellExecute=false})) {
                await Task.Run(()=>p.WaitForExit());
                if(p.ExitCode!=0) throw new IOException(App.Tr("安装程序返回 ","Installer exit code ")+p.ExitCode);
            }
        } catch(Exception e) {
            throw new IOException(App.Tr("WebView2 安装未完成。请从微软官网下载「常青版引导程序」安装后重新打开：\n","WebView2 was not installed. Get the Evergreen Bootstrapper from Microsoft, install it, then reopen the app:\n")+site+"\n\n"+e.GetBaseException().Message);
        } finally {
            note.Dispose();
            try { File.Delete(setup); } catch { }
        }
    }
    async void Init(object sender,EventArgs args) {
        try {
            CoreWebView2Environment environment=null;
            for(bool installed=false;environment==null;installed=true) {
                try { environment=await CoreWebView2Environment.CreateAsync(null,Path.Combine(App.Root,"Browser")); }
                catch(WebView2RuntimeNotFoundException) { if(installed) throw; }
                if(environment!=null) break;
                if(!RuntimeBanner.Prompt(this)) { Close(); return; }
                await InstallWebView();
            }
            await browser.EnsureCoreWebView2Async(environment);
            var web=browser.CoreWebView2;
            web.Settings.AreHostObjectsAllowed=false;
            web.Settings.AreDevToolsEnabled=false;
            web.Settings.AreDefaultScriptDialogsEnabled=true;
            web.Settings.IsStatusBarEnabled=false;
            web.Settings.IsWebMessageEnabled=true;
            web.Settings.IsPasswordAutosaveEnabled=false;
            web.Settings.IsGeneralAutofillEnabled=false;
            web.Settings.IsBuiltInErrorPageEnabled=false;
            web.Settings.AreBrowserAcceleratorKeysEnabled=false;
            web.NewWindowRequested+=delegate(object s, CoreWebView2NewWindowRequestedEventArgs a){a.Handled=true;};
            web.NavigationStarting+=delegate(object s,CoreWebView2NavigationStartingEventArgs a){if(a.Uri!=Page)a.Cancel=true;};
            web.PermissionRequested+=delegate(object s,CoreWebView2PermissionRequestedEventArgs a){a.State=CoreWebView2PermissionState.Deny;};
            web.WebMessageReceived+=Receive;
            browser.ZoomFactorChanged+=delegate{Post(new {zoom=browser.ZoomFactor});};
            byte[] pageBytes=App.Bytes("index.html");
            var assets=new Dictionary<string, string>();
            foreach (var name in Assembly.GetExecutingAssembly().GetManifestResourceNames()) {
                if(name.EndsWith(".js"))assets[name]="text/javascript; charset=utf-8";
                if(name.EndsWith(".css"))assets[name]="text/css; charset=utf-8";
                if(name.EndsWith(".woff2"))assets[name]="font/woff2";
                if(name.EndsWith(".png"))assets[name]="image/png";
            }
            web.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
            web.WebResourceRequested+=delegate(object s,CoreWebView2WebResourceRequestedEventArgs a) {
                if(a.Request.Uri==Page && a.ResourceContext==CoreWebView2WebResourceContext.Document) {
                    a.Response=environment.CreateWebResourceResponse(new MemoryStream(pageBytes),200,"OK","Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
                    return;
                }
                string path=a.Request.Uri.StartsWith(Page,StringComparison.Ordinal) ? a.Request.Uri.Substring(Page.Length) : "";
                string mime;
                if(assets.TryGetValue(path,out mime))
                    a.Response=environment.CreateWebResourceResponse(new MemoryStream(App.Bytes(path)),200,"OK","Content-Type: "+mime+"\r\nCache-Control: no-store");
                else a.Response=environment.CreateWebResourceResponse(null,404,"Not Found","");
            };
            web.Navigate(Page);
        } catch(Exception e) {
            if(!IsDisposed){
                try { RuntimeBanner.Prompt(this,e.GetBaseException().Message); }
                catch { MessageBox.Show(e.GetBaseException().Message,App.ProductName+" · 无法加载窗口 / Could not load window"); }
                Close();
            }
        }
    }
    void Post(object data) { if(!IsDisposed && browser.CoreWebView2!=null) browser.CoreWebView2.PostWebMessageAsJson(json.Serialize(data)); }
    void UI(Action work) { if(IsHandleCreated && !IsDisposed) try { BeginInvoke(work); } catch(InvalidOperationException) {} }
    void Disconnect(string host) {
        Connection old;
        if(!connections.TryGetValue(host,out old))return;
        connections.Remove(host);
        old.Dispose();
    }
    static readonly string profilesPath=Path.Combine(App.Root,"connections.json");
    static void CheckName(string host) {
        if(!Regex.IsMatch(host,@"\A[\p{L}0-9_][\p{L}0-9_.-]{0,27}\z"))
            throw new ArgumentException(App.Tr("名称请使用 1–28 个汉字、字母、数字、点、下划线或短横线。","Use 1–28 letters, digits, periods, underscores or hyphens. Start with a letter, digit or underscore."));
    }
    // Parse a small subset of ssh syntax. No shell, additional command, or arbitrary -o flags.
    static string ParseSsh(string command) {
        if(String.IsNullOrWhiteSpace(command)||command.Length>1024||Regex.IsMatch(command,@"[\x00-\x1f]"))
            throw new ArgumentException(App.Tr("请填写单行 SSH 命令。","Enter a single-line SSH command."));
        var words=new Queue<string>();
        foreach(Match m in Regex.Matches(command,@"(?:""([^""]*)""|'([^']*)'|([^ '""\t]+)|.)")){
            if(m.Value==" ")continue;
            if(m.Value=="\""||m.Value=="'")throw new ArgumentException(App.Tr("请检查 SSH 命令中的引号。","Check the quotation marks in the SSH command."));
            words.Enqueue(m.Groups[1].Success?m.Groups[1].Value:m.Groups[2].Success?m.Groups[2].Value:m.Value);
        }
        if(words.Count>0&&Regex.IsMatch(words.Peek(),@"\Assh(?:\.exe)?\z",RegexOptions.IgnoreCase))words.Dequeue();
        var parts=new List<string>();string target=null;
        const string address=@"(?:[A-Za-z0-9_][A-Za-z0-9_.+-]*@)?(?:[A-Za-z0-9_][A-Za-z0-9_.-]*|\[[0-9a-fA-F:.]+\]|[0-9a-fA-F]*:[0-9a-fA-F:.]+)";
        while(words.Count>0){
            string word=words.Dequeue();
            if(!word.StartsWith("-")){
                if(target!=null||!Regex.IsMatch(word,@"\A"+address+@"\z"))throw new ArgumentException(App.Tr("请只填写 SSH 地址和连接选项，不能附加远程命令。","Enter only the SSH destination and connection options. Remove any remote command."));
                target=word;continue;
            }
            if(!Regex.IsMatch(word,@"\A-[pJli]"))throw new ArgumentException(App.Tr("支持 -p、-J、-l 和 -i。其他参数请写入本机 SSH config 后使用别名。","Supported options are -p, -J, -l and -i. For other options, define a host alias in your local SSH config."));
            string flag=word.Substring(0,2);
            string value=word.Length>2?word.Substring(2):words.Count>0?words.Dequeue():"";
            bool good=false;
            if(flag=="-p")good=Regex.IsMatch(value,@"\A[0-9]{1,5}\z")&&int.Parse(value)>0&&int.Parse(value)<=65535;
            if(flag=="-l")good=Regex.IsMatch(value,@"\A[A-Za-z0-9_][A-Za-z0-9_.+-]*\z");
            if(flag=="-J"){
                good=true;
                foreach(string jump in value.Split(','))if(!Regex.IsMatch(jump,@"\A"+address+@"(?::[0-9]{1,5})?\z"))good=false;
            }
            if(flag=="-i")good=value.Length>0&&!value.StartsWith("-")&&!value.EndsWith("\\")&&value.IndexOfAny(new[]{'"','%','|','<','>','*','?','$'})<0;
            if(!good)throw new ArgumentException(App.Tr("请检查 "+flag+" 的值。","Check the value of "+flag+"."));
            parts.Add(flag+" \""+value+"\"");
        }
        if(target==null)throw new ArgumentException(App.Tr("请填写服务器别名或 user@host。","Enter a host alias or user@host."));
        parts.Add(target);
        return string.Join(" ",parts);
    }
    Dictionary<string,string> Profiles(){
        var good=new Dictionary<string,string>();
        if(!File.Exists(profilesPath))return good;
        Dictionary<string,string> list=null;
        try{list=json.Deserialize<Dictionary<string,string>>(File.ReadAllText(profilesPath,Encoding.UTF8));}
        catch(ArgumentException){}catch(InvalidOperationException){}
        if(list!=null)foreach(var pair in list)
            try{CheckName(pair.Key);ParseSsh(pair.Value);good[pair.Key]=pair.Value;}catch(ArgumentException){}
        // One damaged entry should not hide the others. Keep the original for manual repair.
        if(list==null||good.Count<list.Count)File.Copy(profilesPath,profilesPath+".bad",true);
        return good;
    }
    void SaveProfile(string name,string command,bool replace){
        CheckName(name);
        if(connections.ContainsKey(name))throw new IOException(App.Tr("请先断开此连接。","Disconnect from this server first."));
        var list=Profiles();
        if(command==null)list.Remove(name);
        else{
            ParseSsh(command);
            if(!replace&&list.ContainsKey(name))throw new IOException(App.Tr("名称已存在，请换一个名称。","That name is already in use. Choose another."));
            list[name]=command;
        }
        string tmp=profilesPath+"."+Guid.NewGuid().ToString("N");
        try{
            File.WriteAllText(tmp,json.Serialize(list),new UTF8Encoding(false));
            if(File.Exists(profilesPath))File.Replace(tmp,profilesPath,null);
            else File.Move(tmp,profilesPath);
        }finally{if(File.Exists(tmp))File.Delete(tmp);}
    }
    void Connect(string host,string command,bool quiet) {
        CheckName(host);
        string args=ParseSsh(command);
        Disconnect(host);
        Dictionary<string,string> answers;
        if(!remembered.TryGetValue(host,out answers)) remembered[host]=answers=new Dictionary<string,string>();
        Connection c=connections[host]=new Connection();
        Action<Action> live=work=>UI(delegate {
            Connection current;
            if(connections.TryGetValue(host,out current) && current==c) work();
        });
        c.Start(args,quiet,answers,line=>live(delegate {
            browser.CoreWebView2.PostWebMessageAsJson("{\"source\":"+json.Serialize(host)+",\"response\":"+line+"}");
        }),error=>live(delegate {
            Disconnect(host);
            Post(new {source=host,lost=error});
        }),(id,prompt,again)=>live(delegate { Post(new {source=host,ask=new {id=id,prompt=prompt,again=again}}); }));
    }
    // Servers often have no internet access, so this PC fetches the official tmux build for them.
    async void FetchTmux(int id,string file) {
        try {
            if(!Regex.IsMatch(file,@"\Av[0-9a-z.]{1,12}/tmux-[0-9a-z.]{1,12}-linux-(?:x86_64|arm64)\.tar\.gz\z")) throw new ArgumentException(App.Tr("文件名无效。","Invalid file name."));
            ServicePointManager.SecurityProtocol|=SecurityProtocolType.Tls12;
            using(var web=new WebClient())
                Post(new {id=id,ok=true,value=Convert.ToBase64String(await web.DownloadDataTaskAsync("https://github.com/tmux/tmux-builds/releases/download/"+file))});
        } catch(Exception e) { Post(new {id=id,ok=false,error=e.GetBaseException().Message}); }
    }
    void CancelSave() {
        if(output!=null) { try{output.Dispose();} catch {} output=null; }
        if(partial!=null) { try{File.Delete(partial);} catch {} partial=null; }
        downloadKey=null;
    }
    bool Choose(string name, string key, long length) {
        if (output!=null) throw new IOException(App.Tr("已有下载任务。","A download is already in progress."));
        foreach(char invalid in Path.GetInvalidFileNameChars()) name=name.Replace(invalid,'_');
        using (var dialog=new SaveFileDialog {FileName=name, Title=App.Tr("保存远端文件","Save remote file"),OverwritePrompt=true, AddExtension=false}) {
            if (dialog.ShowDialog(this)!=DialogResult.OK) return false;
            destination=dialog.FileName;
            string temp=Path.Combine(Path.GetDirectoryName(destination),".tmuxlens-"+Guid.NewGuid().ToString("N")+".part");
            output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None);
            partial=temp;
            expectedBytes=length;
            downloadKey=key;
            return true;
        }
    }
    void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if(e.Source!=Page)return;
        int id=0;
        string type="",host="";
        try {
            var msg=json.Deserialize<Dictionary<string,object>>(e.WebMessageAsJson);
            type=(string)msg["type"];
            if(msg.ContainsKey("cluster")) host=(string)msg["cluster"];
            if(msg.ContainsKey("id")) id=Convert.ToInt32(msg["id"]);
            object result=true;
            switch(type) {
                case "language":
                    App.English=msg.ContainsKey("lang") && (msg["lang"] as string)=="en";
                    if(id==0)return;
                    break;
                case "zoom":
                    double factor=Convert.ToDouble(msg["factor"]);
                    if(factor>=.5&&factor<=2)browser.ZoomFactor=factor;
                    Post(new {zoom=browser.ZoomFactor});
                    return;
                case "badge":
                    int total=Convert.ToInt32(msg["count"]);
                    Text=total>0?App.ProductName+" · "+total+App.Tr(" 项已报告完成",total==1?" task reported complete":" tasks reported complete"):App.ProductName;
                    break;
                case "profiles":result=new List<KeyValuePair<string,string>>(Profiles());break;
                case "saveProfile":SaveProfile(host,(string)msg["command"],Convert.ToBoolean(msg["replace"]));break;
                case "removeProfile":SaveProfile(host,null,true);break;
                case "connect":Connect(host,(string)msg["command"],msg.ContainsKey("quiet")&&Convert.ToBoolean(msg["quiet"]));return;
                case "disconnect":Disconnect(host);remembered.Remove(host);return;
                case "answer":
                    Connection asking;
                    if(connections.TryGetValue(host,out asking)) asking.Reply(Convert.ToInt32(msg["ask"]),(string)msg["text"]);
                    return;
                case "fetchTmux":FetchTmux(id,(string)msg["file"]);return;
                case "call":
                    Connection connection;
                    if(!connections.TryGetValue(host,out connection)) throw new IOException(App.Tr("SSH 连接已断开。","SSH is disconnected."));
                    connection.Request(e.WebMessageAsJson);return;
                case "copy": Clipboard.SetText((string)msg["text"]);break;
                case "pasteText":result=Clipboard.ContainsText()?Clipboard.GetText():"";break;
                case "choose":result=Choose((string)msg["name"],(string)msg["key"],Convert.ToInt64(msg["length"]));break;
                case "append":
                    if(output==null || downloadKey!=(string)msg["key"]) throw new IOException(App.Tr("下载已停止。","The download stopped."));
                    byte[] bytes=Convert.FromBase64String((string)msg["data"]);
                    if(output.Position!=Convert.ToInt64(msg["offset"]) || output.Position+bytes.Length>expectedBytes)
                        throw new IOException(App.Tr("下载数据顺序异常。","Download chunks arrived out of order."));
                    output.Write(bytes,0,bytes.Length);
                    break;
                case "commit":
                    if(output==null || downloadKey!=(string)msg["key"] || output.Position!=expectedBytes)
                        throw new IOException(App.Tr("下载不完整。","The download is incomplete."));
                    output.Dispose(); output=null;
                    if(File.Exists(destination)) File.Replace(partial,destination,null);
                    else File.Move(partial,destination);
                    partial=null; downloadKey=null;
                    break;
                case "abort": if(downloadKey==(string)msg["key"]) CancelSave();break;
                case "about":
                    using(var licenseWindow=new Form {Text=App.ProductName+" · "+App.Tr("组件许可","Licenses"),Width=760,Height=600,StartPosition=FormStartPosition.CenterParent}) {
                        var licenses=new TextBox {Dock=DockStyle.Fill, ReadOnly=true, Multiline=true, ScrollBars=ScrollBars.Vertical};
                        licenses.Text=(App.Asset("TmuxLens.LICENSE")+"\n\n"+App.Asset("licenses.txt")+"\n\nMicrosoft WebView2\n"+App.Asset("LICENSE.txt")+"\n"+App.Asset("NOTICE.txt")).Replace("\r","").Replace("\n","\r\n");
                        licenseWindow.Controls.Add(licenses);
                        licenseWindow.ShowDialog(this);
                    }
                    break;
                default:throw new InvalidOperationException(App.Tr("未知请求。","Unknown request."));
            }
            Post(new {id=id,ok=true,value=result});
        } catch(Exception ex) {
            if(type=="connect"){ Disconnect(host); Post(new {source=host,lost=ex.Message}); }
            else Post(new {id=id,ok=false,error=ex.Message});
        }
    }
}
