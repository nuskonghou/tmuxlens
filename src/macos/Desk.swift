// The macOS window. src/ui and src/remote are shared with the Windows client in src/windows/Desk.cs.
import AppKit
import WebKit

enum App {
    static let name = "TmuxLens"
    // The home page sets the language before requesting profiles or connecting.
    static var english = !(Locale.preferredLanguages.first ?? "en").hasPrefix("zh")
    static func tr(_ zh: String, _ en: String) -> String { english ? en : zh }

    static let testData = ProcessInfo.processInfo.environment["TMUXLENS_DATA"].flatMap { $0.isEmpty ? nil : URL(fileURLWithPath: $0) }
    static let root = testData ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent(name)

    // Everything the page may load, by the name it asks for.
    static let assets: [String: URL] = {
        let folder = Bundle.main.resourceURL!.appendingPathComponent("web")
        var found: [String: URL] = [:]
        for name in FileManager.default.enumerator(atPath: folder.path)?.allObjects as? [String] ?? [] {
            found[name] = folder.appendingPathComponent(name)
        }
        return found
    }()
    static func asset(_ name: String) -> Data { assets[name].flatMap { try? Data(contentsOf: $0) } ?? Data() }

    @MainActor static func run() -> Int32 {
        if let socket = ProcessInfo.processInfo.environment[Connection.variable], CommandLine.arguments.count > 1 {
            return LocalSocket.ask(socket, CommandLine.arguments.dropFirst().joined(separator: " "))
        }
        start(Desk())
        return 0
    }

    @MainActor static func start(_ desk: Desk) {
        // Commands must arrive as typed: no curly quotes, long dashes or accent menu on a held key.
        for key in ["WebAutomaticQuoteSubstitutionEnabled", "WebAutomaticDashSubstitutionEnabled", "WebAutomaticTextReplacementEnabled",
                    "WebAutomaticSpellingCorrectionEnabled", "NSAutomaticQuoteSubstitutionEnabled", "NSAutomaticDashSubstitutionEnabled",
                    "NSAutomaticPeriodSubstitutionEnabled", "NSAutomaticCapitalizationEnabled", "NSAutomaticSpellingCorrectionEnabled",
                    "ApplePressAndHoldEnabled"] {
            UserDefaults.standard.set(false, forKey: key)
        }
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        self.desk = desk
        app.delegate = desk
        app.run()
    }
    @MainActor private static var desk: Desk?  // The application holds its delegate only weakly.
}

struct Profile: Codable {
    let name: String
    var command: String
}

// Saved connections, in the order they were added.
enum Profiles {
    static let file = App.root.appendingPathComponent("connections.json")

    static func check(_ name: String) throws {
        if !matches(name, "\\A[\\p{L}0-9_][\\p{L}0-9_.-]{0,27}\\z") {
            throw Failure("名称请使用 1–28 个汉字、字母、数字、点、下划线或短横线。", "Use 1–28 letters, digits, periods, underscores or hyphens. Start with a letter, digit or underscore.")
        }
    }

    static func load() -> [Profile] {
        guard let data = try? Data(contentsOf: file) else { return [] }
        let list = (try? JSONSerialization.jsonObject(with: data)) as? [Any]
        let good = (list ?? []).compactMap { entry -> Profile? in
            guard let pair = entry as? [String: String], let name = pair["name"], let command = pair["command"],
                  (try? check(name)) != nil, (try? SshCommand.parse(command)) != nil else { return nil }
            return Profile(name: name, command: command)
        }
        // One damaged entry should not hide the others. Keep the original for manual repair.
        if list == nil || good.count < list!.count {
            try? data.write(to: file.appendingPathExtension("bad"), options: .atomic)
        }
        return good
    }

    static func save(_ name: String, _ command: String?, replace: Bool) throws {
        try check(name)
        var list = load()
        let index = list.firstIndex { $0.name == name }
        if let command = command {
            _ = try SshCommand.parse(command)
            if let index = index {
                if !replace { throw Failure("名称已存在，请换一个名称。", "That name is already in use. Choose another.") }
                list[index].command = command
            } else { list.append(Profile(name: name, command: command)) }
        } else if let index = index { list.remove(at: index) }
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .withoutEscapingSlashes]
        try FileManager.default.createDirectory(at: App.root, withIntermediateDirectories: true)
        try encoder.encode(list).write(to: file, options: .atomic)
    }
}

// A file on its way from the server. It takes the chosen place only once it is complete.
final class Download {
    let key: String
    private let destination: URL, length: Int, folder: URL, partial: URL, output: FileHandle
    private var written = 0

    init(_ key: String, to destination: URL, length: Int) throws {
        self.key = key
        self.destination = destination
        self.length = length
        folder = try FileManager.default.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: destination, create: true)
        partial = folder.appendingPathComponent(destination.lastPathComponent)
        guard FileManager.default.createFile(atPath: partial.path, contents: nil) else { throw CocoaError(.fileWriteUnknown) }
        output = try FileHandle(forWritingTo: partial)
    }
    func append(_ data: Data, at offset: Int) throws {
        if offset != written || written + data.count > length { throw Failure("下载数据顺序异常。", "Download chunks arrived out of order.") }
        try output.write(contentsOf: data)
        written += data.count
    }
    func commit() throws {
        if written != length { throw Failure("下载不完整。", "The download is incomplete.") }
        try output.close()
        if FileManager.default.fileExists(atPath: destination.path) {
            _ = try FileManager.default.replaceItemAt(destination, withItemAt: partial)
        } else {
            try FileManager.default.moveItem(at: partial, to: destination)
        }
        cancel()
    }
    func cancel() {
        try? output.close()
        try? FileManager.default.removeItem(at: folder)
    }
}

final class PageView: WKWebView {
    // Reloading would forget the open tabs while their connections stay up.
    override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) {
        menu.items.removeAll { $0.identifier?.rawValue == "WKMenuItemIdentifierReload" }
        super.willOpenMenu(menu, with: event)
    }
}

class Desk: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler, WKURLSchemeHandler {
    static let page = URL(string: "tmuxlens://app/")!
    // The page talks to WebView2 on Windows. Offer the same small interface here.
    private static let adapter = """
    (() => {
      const listeners = [];
      window.chrome = {webview: {
        postMessage: data => webkit.messageHandlers.desk.postMessage(JSON.stringify(data)),
        addEventListener: (type, listener) => listeners.push(listener)
      }};
      Object.defineProperty(window, 'deskMessage', {value: text => {
        const data = JSON.parse(text);
        for (const listener of listeners) listener({data});
      }});
      // WebKit reports the Return that ends Chinese or Japanese input after the input is over.
      addEventListener('keydown', e => {
        if (e.keyCode === 229 && !e.isComposing) Object.defineProperty(e, 'isComposing', {value: true});
      }, true);
    })();
    """
    private(set) var window: NSWindow!
    private(set) var web: WKWebView!
    private var licenses: NSWindow?
    private var connections: [String: Connection] = [:]
    private var remembered: [String: Answers] = [:]
    private var download: Download?
    private var choosing = false

    // MARK: Window

    func applicationDidFinishLaunching(_ notification: Notification) {
        let settings = WKWebViewConfiguration()
        settings.setURLSchemeHandler(self, forURLScheme: Desk.page.scheme!)
        settings.userContentController.add(self, name: "desk")
        settings.userContentController.addUserScript(WKUserScript(source: Desk.adapter, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        if App.testData != nil { settings.websiteDataStore = .nonPersistent() }
        web = PageView(frame: .zero, configuration: settings)
        web.uiDelegate = self
        web.navigationDelegate = self
        web.underPageBackgroundColor = .white

        let area = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1440, height: 900)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: min(1360, area.width * 0.92), height: min(860, area.height * 0.91)),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = App.name
        window.appearance = NSAppearance(named: .aqua)
        window.contentMinSize = NSSize(width: 770, height: 480)
        window.isReleasedWhenClosed = false
        window.tabbingMode = .disallowed
        window.contentView = web
        window.center()
        if App.testData == nil { window.setFrameAutosaveName("Desk") }
        buildMenu()
        web.load(URLRequest(url: Desk.page))
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        NSApp.activate(ignoringOtherApps: true)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) {
        for connection in connections.values { connection.stop(now: true) }
        download?.cancel()
    }

    // Command+C, Command+V and the like only work in a Mac app through its menu.
    private func buildMenu() {
        let bar = NSMenu()
        func menu(_ title: String, _ entries: [(String, Selector, String, NSEvent.ModifierFlags)?]) -> NSMenu {
            let menu = NSMenu(title: title), item = NSMenuItem()
            for entry in entries {
                guard let (label, action, key, modifiers) = entry else { menu.addItem(.separator()); continue }
                menu.addItem(withTitle: label, action: action, keyEquivalent: key).keyEquivalentModifierMask = modifiers
            }
            item.submenu = menu
            bar.addItem(item)
            return menu
        }
        _ = menu(App.name, [
            (App.tr("关于 TmuxLens", "About TmuxLens"), #selector(NSApplication.orderFrontStandardAboutPanel(_:)), "", []),
            (App.tr("组件许可", "Licenses"), #selector(showLicenses), "", []), nil,
            (App.tr("隐藏 TmuxLens", "Hide TmuxLens"), #selector(NSApplication.hide(_:)), "h", .command),
            (App.tr("隐藏其他", "Hide Others"), #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            (App.tr("全部显示", "Show All"), #selector(NSApplication.unhideAllApplications(_:)), "", []), nil,
            (App.tr("退出 TmuxLens", "Quit TmuxLens"), #selector(NSApplication.terminate(_:)), "q", .command)])
        _ = menu(App.tr("编辑", "Edit"), [
            (App.tr("撤销", "Undo"), Selector(("undo:")), "z", .command),
            (App.tr("重做", "Redo"), Selector(("redo:")), "z", [.command, .shift]), nil,
            (App.tr("剪切", "Cut"), #selector(NSText.cut(_:)), "x", .command),
            (App.tr("复制", "Copy"), #selector(NSText.copy(_:)), "c", .command),
            (App.tr("粘贴", "Paste"), #selector(NSText.paste(_:)), "v", .command),
            (App.tr("全选", "Select All"), #selector(NSText.selectAll(_:)), "a", .command)])
        NSApp.windowsMenu = menu(App.tr("窗口", "Window"), [
            (App.tr("最小化", "Minimize"), #selector(NSWindow.performMiniaturize(_:)), "m", .command),
            (App.tr("缩放", "Zoom"), #selector(NSWindow.performZoom(_:)), "", []),
            (App.tr("进入或退出全屏", "Toggle Full Screen"), #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        NSApp.mainMenu = bar
    }

    @objc private func showLicenses() {
        let scroll = NSTextView.scrollableTextView()
        let text = scroll.documentView as! NSTextView
        text.isEditable = false
        text.font = .monospacedSystemFont(ofSize: 11, weight: .regular)
        text.textContainerInset = NSSize(width: 12, height: 12)
        text.string = ["TmuxLens.LICENSE", "licenses.txt"].map { String(decoding: App.asset($0), as: UTF8.self) }.joined(separator: "\n\n")
        licenses = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 760, height: 600), styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        licenses!.title = App.name + " · " + App.tr("组件许可", "Licenses")
        licenses!.isReleasedWhenClosed = false
        licenses!.contentView = scroll
        licenses!.center()
        licenses!.makeKeyAndOrderFront(nil)
    }

    // MARK: Page

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!, name = url == Desk.page ? "index.html" : String(url.path.dropFirst())
        let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "png": "image/png", "woff2": "font/woff2"]
        guard let file = App.assets[name], let type = types[file.pathExtension], let data = try? Data(contentsOf: file) else {
            return task.didFailWithError(URLError(.fileDoesNotExist))
        }
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                        headerFields: ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-store"])!)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url == Desk.page && action.navigationType == .other ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        for host in Array(connections.keys) { disconnect(host) }
        webView.load(URLRequest(url: Desk.page))
    }

    private func show(_ message: String, cancel: Bool, _ done: @escaping @MainActor (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = App.name
        alert.informativeText = message
        alert.addButton(withTitle: App.tr("确定", "OK"))
        if cancel { alert.addButton(withTitle: App.tr("取消", "Cancel")) }
        alert.beginSheetModal(for: window) { done($0 == .alertFirstButtonReturn) }
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void) {
        show(message, cancel: false) { _ in completionHandler() }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        show(message, cancel: true, completionHandler)
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }
    func choosePlace(for name: String, _ done: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.message = App.tr("保存远端文件", "Save remote file")
        panel.nameFieldStringValue = name
        panel.beginSheetModal(for: window) { done($0 == .OK ? panel.url : nil) }
    }

    // MARK: Messages

    private func json(_ value: Any) -> String {
        String(decoding: (try? JSONSerialization.data(withJSONObject: value, options: .fragmentsAllowed)) ?? Data("null".utf8), as: UTF8.self)
    }
    private func post(_ text: String) {
        web.callAsyncJavaScript("deskMessage(text)", arguments: ["text": text], in: nil, in: .page, completionHandler: nil)
    }
    private func finish(_ id: Int, _ value: Any = true) { post(json(["id": id, "ok": true, "value": value])) }
    private func fail(_ id: Int, _ error: Error) { post(json(["id": id, "ok": false, "error": error.localizedDescription])) }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let text = message.body as? String,
              let packet = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any],
              let type = packet["type"] as? String else { return }
        let id = packet["id"] as? Int ?? 0, host = packet["cluster"] as? String ?? ""
        func string(_ key: String) -> String { packet[key] as? String ?? "" }
        do {
            switch type {
            case "language":
                App.english = string("lang") == "en"
                buildMenu()
                return
            case "zoom":
                guard let factor = packet["factor"] as? Double, (0.5...2).contains(factor) else { return }
                web.pageZoom = factor
                post(json(["zoom": factor]))
            case "badge":
                let total = packet["count"] as? Int ?? 0
                window.title = total > 0 ? "\(App.name) · \(total)" + App.tr(" 项已报告完成", total == 1 ? " task reported complete" : " tasks reported complete") : App.name
                NSApp.dockTile.badgeLabel = total > 0 ? String(total) : nil
                finish(id)
            case "profiles": finish(id, Profiles.load().map { ["Key": $0.name, "Value": $0.command] })
            case "saveProfile", "removeProfile":
                if connections[host] != nil { throw Failure("请先断开此连接。", "Disconnect from this server first.") }
                try Profiles.save(host, type == "saveProfile" ? string("command") : nil, replace: packet["replace"] as? Bool ?? false)
                finish(id)
            case "connect":
                do { try connect(host, string("command"), quiet: packet["quiet"] as? Bool ?? false) } catch {
                    disconnect(host)
                    post(json(["source": host, "lost": error.localizedDescription]))
                }
            case "disconnect":
                disconnect(host)
                remembered[host] = nil
            case "answer": connections[host]?.answer(packet["ask"] as? Int ?? 0, string("text"))
            case "call":
                guard let connection = connections[host] else { throw Failure("SSH 连接已断开。", "SSH is disconnected.") }
                try connection.request(Data(text.utf8))
            case "fetchTmux": try fetchTmux(id, string("file"))
            case "copy":
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(string("text"), forType: .string)
                finish(id)
            case "pasteText": finish(id, NSPasteboard.general.string(forType: .string) ?? "")
            case "choose": try choose(id, string("name"), string("key"), packet["length"] as? Int ?? 0)
            case "append":
                guard let download = download, download.key == string("key"), let data = Data(base64Encoded: string("data")) else { throw Failure("下载已停止。", "The download stopped.") }
                try download.append(data, at: packet["offset"] as? Int ?? -1)
                finish(id)
            case "commit":
                guard let current = download, current.key == string("key") else { throw Failure("下载已停止。", "The download stopped.") }
                try current.commit()
                download = nil
                finish(id)
            case "abort":
                if download?.key == string("key") {
                    download?.cancel()
                    download = nil
                }
                finish(id)
            case "about":
                showLicenses()
                finish(id)
            default: throw Failure("未知请求。", "Unknown request.")
            }
        } catch { fail(id, error) }
    }

    private func connect(_ host: String, _ command: String, quiet: Bool) throws {
        try Profiles.check(host)
        let destination = try SshCommand.parse(command)
        disconnect(host)
        let answers = remembered[host] ?? Answers()
        remembered[host] = answers
        let connection = Connection()
        connections[host] = connection
        // Ignore anything a replaced connection still has to say.
        let live = { [weak self, weak connection] () -> Desk? in
            if let self = self, let connection = connection, self.connections[host] === connection { return self }
            return nil
        }
        let source = json(host)
        connection.receive = { line in live()?.post("{\"source\":\(source),\"response\":\(String(decoding: line, as: UTF8.self))}") }
        connection.ended = { error in
            guard let desk = live() else { return }
            desk.disconnect(host)
            desk.post(desk.json(["source": host, "lost": error]))
        }
        connection.ask = { id, prompt, again in
            guard let desk = live() else { return }
            desk.post(desk.json(["source": host, "ask": ["id": id, "prompt": prompt, "again": again] as [String: Any]]))
        }
        try connection.start(destination, quiet: quiet, answers: answers)
    }
    private func disconnect(_ host: String) { connections.removeValue(forKey: host)?.stop() }

    // Servers often have no internet access, so this Mac fetches the official tmux build for them.
    private func fetchTmux(_ id: Int, _ file: String) throws {
        guard matches(file, "\\Av[0-9a-z.]{1,12}/tmux-[0-9a-z.]{1,12}-linux-(?:x86_64|arm64)\\.tar\\.gz\\z") else { throw Failure("文件名无效。", "Invalid file name.") }
        let url = URL(string: "https://github.com/tmux/tmux-builds/releases/download/" + file)!
        URLSession.shared.dataTask(with: url) { data, response, error in
            DispatchQueue.main.async {
                let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                if let data = data, status == 200 { self.finish(id, data.base64EncodedString()) } else { self.fail(id, error ?? Failure("GitHub 返回 \(status)", "GitHub returned \(status)")) }
            }
        }.resume()
    }

    private func choose(_ id: Int, _ name: String, _ key: String, _ length: Int) throws {
        if download != nil || choosing { throw Failure("已有下载任务。", "A download is already in progress.") }
        choosing = true
        choosePlace(for: name.replacingOccurrences(of: "[/:\\x00-\\x1f]", with: "_", options: .regularExpression)) { place in
            self.choosing = false
            guard let place = place else { return self.finish(id, false) }
            do {
                self.download = try Download(key, to: place, length: length)
                self.finish(id)
            } catch { self.fail(id, error) }
        }
    }
}
