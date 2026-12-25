using System;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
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
[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyFileVersion("0.1.0.0")]

static class App {
    public const string ProductName = "TmuxLens";
    // The home page sets the language before requesting profiles or connecting.
    public static volatile bool English;
    public static string Tr(string zh, string en) { return English ? en : zh; }
    public static readonly string Root = DataRoot(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
    static string DataRoot(string local) {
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
    [STAThread] static void Main() {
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
        } catch (Exception e) { MessageBox.Show(e.GetBaseException().Message, ProductName+" · 启动失败 / Startup failed"); }
    }
    [MethodImpl(MethodImplOptions.NoInlining)] static void Run(string runtime) {
        CoreWebView2Environment.SetLoaderDllFolderPath(runtime);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Desk());
    }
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
    public void Start(string destinationArgs, Action<string> receive, Action<string> ended) {
        string ssh = Path.Combine(Environment.SystemDirectory,"OpenSSH","ssh.exe");
        string args = "-T -C -o BatchMode=yes -o ConnectTimeout=45 -o ServerAliveInterval=15 -o ServerAliveCountMax=3 "
            + destinationArgs + " \"python3 -u -c 'import base64,sys;exec(base64.b64decode(sys.stdin.buffer.readline()))'\"";
        proc.StartInfo = new ProcessStartInfo(ssh,args) {
            UseShellExecute=false, CreateNoWindow=true, RedirectStandardInput=true,
            RedirectStandardError=true, RedirectStandardOutput=true,
            StandardOutputEncoding=Encoding.UTF8, StandardErrorEncoding=Encoding.UTF8
        };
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
                    if (line.StartsWith("{\"ready\":") || line.StartsWith("{\"id\":")) receive(line);
                }
                if (closed==0) {
                    proc.WaitForExit(600);
                    string error;
                    lock(errors) error=errors.ToString().Trim();
                    ended(error.Length>0 ? error : App.Tr("SSH 连接已关闭。","The SSH connection closed."));
                }
            } catch (Exception e) { if (closed==0) ended(e.Message); }
        },TaskCreationOptions.LongRunning);
    }
    public void Request(string line) {
        if (closed!=0 || !queue.TryAdd(line)) throw new IOException(App.Tr("SSH 未连接或请求过多，请稍后重试。","SSH is disconnected or busy. Try again shortly."));
    }
    public void Dispose() {
        if (Interlocked.Exchange(ref closed,1)!=0) return;
        queue.CompleteAdding();
        Task.Run(delegate {
            try { if(!proc.WaitForExit(1200) && job==IntPtr.Zero) proc.Kill(); } catch { }
            if(job!=IntPtr.Zero) { TerminateJobObject(job,0); CloseHandle(job); }
            try { proc.Dispose(); } catch { }
        });
    }
}

sealed class Desk : Form {
    // Keep the embedded page origin stable for localStorage (language, recent panes, stars).
    const string Page = "https://panedesk.invalid/";
    readonly WebView2 browser = new WebView2();
    readonly JavaScriptSerializer json = new JavaScriptSerializer{MaxJsonLength=16000000};
    readonly Dictionary<string, Connection> connections = new Dictionary<string, Connection>();
    FileStream output;
    string destination, partial, downloadKey;
    long expectedBytes;
    public Desk() {
        Text=App.ProductName;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(247,249,249);
        StartPosition=FormStartPosition.CenterScreen;
        AutoScaleMode=AutoScaleMode.Dpi;
        AutoScaleDimensions=new SizeF(96,96);
        var area=Screen.PrimaryScreen.WorkingArea;
        float scale;
        using (var g=CreateGraphics()) scale=g.DpiX/96f;
        Size=new Size(Math.Min((int)(1360*scale),(int)(area.Width*.92)), Math.Min((int)(890*scale),(int)(area.Height*.91)));
        MinimumSize=new Size((int)(770*scale),(int)(510*scale));
        browser.Dock=DockStyle.Fill;
        browser.DefaultBackgroundColor=BackColor;
        Controls.Add(browser);
        Shown += Init;
        FormClosed += delegate { foreach(var key in new List<string>(connections.Keys)) Disconnect(key); CancelSave(); };
    }
    async void Init(object sender,EventArgs args) {
        try {
            var environment=await CoreWebView2Environment.CreateAsync(null,Path.Combine(App.Root,"Browser"));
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
            byte[] pageBytes=App.Bytes("index.html");
            var assets=new Dictionary<string, string>();
            foreach (var name in Assembly.GetExecutingAssembly().GetManifestResourceNames()) {
                if(name.EndsWith(".js"))assets[name]="text/javascript; charset=utf-8";
                if(name.EndsWith(".css"))assets[name]="text/css; charset=utf-8";
                if(name.EndsWith(".woff2"))assets[name]="font/woff2";
                if(name=="tmuxlens.png")assets[name]="image/png";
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
        } catch(Exception e) { MessageBox.Show(e.ToString(),App.ProductName+" · 无法加载窗口 / Could not load window"); Close(); }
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
        if(!File.Exists(profilesPath))return new Dictionary<string,string>();
        var list=json.Deserialize<Dictionary<string,string>>(File.ReadAllText(profilesPath,Encoding.UTF8));
        foreach(var pair in list){CheckName(pair.Key);ParseSsh(pair.Value);}
        return list;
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
    void Connect(string host,string command) {
        CheckName(host);
        string args=ParseSsh(command);
        Disconnect(host);
        Connection c=connections[host]=new Connection();
        c.Start(args,line=>UI(delegate {
            Connection current;
            if(connections.TryGetValue(host,out current) && current==c)
                browser.CoreWebView2.PostWebMessageAsJson("{\"source\":"+json.Serialize(host)+",\"response\":"+line+"}");
        }),error=>UI(delegate {
            Connection current;
            if(connections.TryGetValue(host,out current) && current==c) { Disconnect(host); Post(new {source=host,lost=error}); }
        }));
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
                case "badge":
                    int total=Convert.ToInt32(msg["count"]);
                    Text=total>0?App.ProductName+" · "+total+App.Tr(" 项已报告完成",total==1?" task reported complete":" tasks reported complete"):App.ProductName;
                    break;
                case "profiles":result=new List<KeyValuePair<string,string>>(Profiles());break;
                case "saveProfile":SaveProfile(host,(string)msg["command"],Convert.ToBoolean(msg["replace"]));break;
                case "removeProfile":SaveProfile(host,null,true);break;
                case "connect":Connect(host,(string)msg["command"]);return;
                case "disconnect":Disconnect(host);return;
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
                    using(var licenseWindow=new Form {Text=App.ProductName+" · "+App.Tr("组件许可","Third-party licenses"),Width=760,Height=600,StartPosition=FormStartPosition.CenterParent}) {
                        var licenses=new TextBox {Dock=DockStyle.Fill, ReadOnly=true, Multiline=true, ScrollBars=ScrollBars.Vertical};
                        licenses.Text=(App.Asset("licenses.txt")+"\n\nMicrosoft WebView2\n"+App.Asset("LICENSE.txt")+"\n"+App.Asset("NOTICE.txt")).Replace("\r","").Replace("\n","\r\n");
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
