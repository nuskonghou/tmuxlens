// The macOS windows. src/ui and src/remote are shared with the Windows client in src/windows/Desk.cs.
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
        start(Workspace())
        return 0
    }

    @MainActor static func start(_ workspace: Workspace) {
        // Commands must arrive as typed: no curly quotes, long dashes or accent menu on a held key.
        for key in ["WebAutomaticQuoteSubstitutionEnabled", "WebAutomaticDashSubstitutionEnabled", "WebAutomaticTextReplacementEnabled",
                    "WebAutomaticSpellingCorrectionEnabled", "NSAutomaticQuoteSubstitutionEnabled", "NSAutomaticDashSubstitutionEnabled",
                    "NSAutomaticPeriodSubstitutionEnabled", "NSAutomaticCapitalizationEnabled", "NSAutomaticSpellingCorrectionEnabled",
                    "ApplePressAndHoldEnabled"] {
            UserDefaults.standard.set(false, forKey: key)
        }
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        self.workspace = workspace
        app.delegate = workspace
        app.run()
    }
    @MainActor private static var workspace: Workspace?  // The application holds its delegate only weakly.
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
        if offset != written || length >= 0 && written + data.count > length { throw Failure("下载数据顺序异常。", "Download chunks arrived out of order.") }
        try output.write(contentsOf: data)
        written += data.count
    }
    // The size of an archive is known only once it is complete.
    func commit(_ total: Int) throws {
        if written != (length < 0 ? total : length) { throw Failure("下载不完整。", "The download is incomplete.") }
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

// One server in use. Every window that shows it shares the same SSH connection.
final class Link {
    let ssh = Connection()
    var desks: [Desk] = []
    var ready = false
    var question: [String: Any]?
}

// Says where a tab will go while it is dragged outside its window.
@MainActor final class DragNote {
    private let text = NSTextField(labelWithString: "")
    private let panel = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)

    init() {
        let box = NSView()
        text.font = .systemFont(ofSize: 13, weight: .medium)
        text.textColor = .white
        box.wantsLayer = true
        box.layer?.backgroundColor = NSColor(srgbRed: 16 / 255, green: 102 / 255, blue: 81 / 255, alpha: 1).cgColor
        box.layer?.cornerRadius = 7
        box.addSubview(text)
        panel.contentView = box
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.level = .popUpMenu
        panel.ignoresMouseEvents = true
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
    }
    func follow(_ at: NSPoint, _ message: String) {
        text.stringValue = message
        text.sizeToFit()
        text.setFrameOrigin(NSPoint(x: 11, y: 7))
        let size = NSSize(width: text.frame.width + 22, height: text.frame.height + 14)
        panel.setFrame(NSRect(origin: NSPoint(x: at.x + 14, y: at.y - 18 - size.height), size: size), display: true)
        panel.orderFrontRegardless()
    }
    func hide() { panel.orderOut(nil) }
}

// Owns what the windows share: the connections, the menu, the Dock icon and the windows themselves.
class Workspace: NSObject, NSApplicationDelegate, WKURLSchemeHandler {
    // The window used last is at the end.
    private(set) var desks: [Desk] = []
    private var links: [String: Link] = [:]
    private var remembered: [String: Answers] = [:]
    private var licenses: NSWindow?
    private var slot = 0
    private lazy var note = DragNote()
    // The windows share the language and other choices that the page stores.
    let store: WKWebsiteDataStore = App.testData == nil ? .default() : .nonPersistent()
    var pointer: NSPoint { NSEvent.mouseLocation }

    // MARK: Windows

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        _ = try? open(from: nil, [String: Any](), at: nil)
        NSApp.activate(ignoringOtherApps: true)
    }
    // Closing the last window keeps the app in the Dock with its connections. A click there brings the window back.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        _ = showHidden()
        return true
    }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) {
        for link in links.values { link.ssh.stop(now: true) }
        for desk in desks { desk.cancelDownload() }
    }
    func applicationDockMenu(_ sender: NSApplication) -> NSMenu? {
        let menu = NSMenu()
        menu.addItem(withTitle: App.tr("新建窗口", "New Window"), action: #selector(newWindow), keyEquivalent: "").target = self
        return menu
    }

    private func showHidden() -> Bool {
        let hidden = desks.filter { !$0.window.isVisible && !$0.window.isMiniaturized }
        for desk in hidden { desk.window.makeKeyAndOrderFront(nil) }
        return !hidden.isEmpty
    }
    @objc func newWindow() {
        NSApp.activate(ignoringOtherApps: true)
        if !showHidden() { desks.last?.post(["newWindow": true]) }
    }
    // A new window takes the size of the one it comes from. "open" says what to show in it.
    func open(from: Desk?, _ open: Any, at: NSPoint?) throws -> Desk {
        if desks.count >= Connection.maxWindows - 1 { throw Failure("打开的窗口太多了。", "Too many windows are open.") }
        repeat { slot = slot % (Connection.maxWindows - 1) + 1 } while desks.contains(where: { $0.slot == slot })
        let desk = Desk(self, slot, from: from, open, at: at)
        desks.append(desk)
        desk.window.makeKeyAndOrderFront(nil)
        desk.window.makeFirstResponder(desk.web)
        return desk
    }
    func used(_ desk: Desk) {
        guard let index = desks.firstIndex(where: { $0 === desk }) else { return }
        desks.append(desks.remove(at: index))
    }
    func closed(_ desk: Desk) {
        desks.removeAll { $0 === desk }
        leaveAll(desk)
        note.hide()
        updateBadge()
    }
    func updateBadge() {
        let total = desks.reduce(0) { $0 + $1.badge }
        NSApp.dockTile.badgeLabel = total > 0 ? String(total) : nil
    }
    func tell(except desk: Desk, _ message: [String: Any]) {
        for other in desks where other !== desk { other.post(message) }
    }
    func choosePlace(for name: String, in window: NSWindow, _ done: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.message = App.tr("保存远端文件", "Save remote file")
        panel.nameFieldStringValue = name
        panel.beginSheetModal(for: window) { done($0 == .OK ? panel.url : nil) }
    }

    // MARK: Dragging a tab out of a window

    private func desk(at point: NSPoint) -> Desk? {
        let number = NSWindow.windowNumber(at: point, belowWindowWithWindowNumber: 0)
        return desks.first { $0.window.windowNumber == number }
    }
    func drag(_ from: Desk, _ name: String, all: Bool) {
        let target = desk(at: pointer)
        let place = target != nil && target !== from ? App.tr("移到这个窗口", "Move to this window") : all ? "" : App.tr("移到新窗口", "Move to new window")
        note.follow(pointer, place.isEmpty ? name : place + " · " + name)
    }
    func endDrag() { note.hide() }
    // The only tab of a window has nothing to gain from a new one.
    func drop(_ from: Desk, _ open: Any, all: Bool) throws -> Bool {
        let point = pointer
        if let target = desk(at: point), target !== from {
            if !target.loaded { throw Failure("那个窗口还没准备好，请再试一次。", "That window is not ready yet. Try again.") }
            target.post(["adopt": open])
            target.window.makeKeyAndOrderFront(nil)
            return true
        }
        if all { return false }
        _ = try self.open(from: from, open, at: point)
        return true
    }

    // MARK: Connections

    func inUse(_ host: String) -> Bool { links[host] != nil }
    func connect(_ desk: Desk, _ host: String, _ command: String, quiet: Bool) throws {
        try Profiles.check(host)
        let destination = try SshCommand.parse(command)
        leave(desk, host)
        if let link = links[host] {
            link.desks.append(desk)
            if !quiet { link.ssh.quiet = false }
            if link.ready { desk.post(["source": host, "joined": true]) } else if link.question != nil { desk.post(["source": host, "waiting": true]) }
            return
        }
        let answers = remembered[host] ?? Answers(), link = Link()
        remembered[host] = answers
        links[host] = link
        link.desks.append(desk)
        link.ssh.quiet = quiet
        // Ignore anything a replaced connection still has to say.
        let live = { [weak self, weak link] () -> Link? in
            guard let self = self, let link = link, self.links[host] === link else { return nil }
            return link
        }
        let source = Desk.json(host)
        link.ssh.receive = { line, ready, slot in
            guard let link = live() else { return }
            // Only the first packet is for everyone. All others name a window.
            let everyone = ready || !link.ready
            if ready { link.ready = true }
            let text = "{\"source\":\(source),\"response\":\(String(decoding: line, as: UTF8.self))}"
            for desk in link.desks where everyone || desk.slot == slot { desk.post(text) }
        }
        link.ssh.ended = { [weak self] error in
            if live() != nil { self?.lose(host, error) }
        }
        link.ssh.ask = { [weak self] id, prompt, again in
            guard let link = live() else { return }
            link.question = ["source": host, "ask": ["id": id, "prompt": prompt, "again": again] as [String: Any]]
            self?.ask(host, link)
        }
        do { try link.ssh.start(destination, answers: answers) } catch { lose(host, error.localizedDescription) }
    }
    // One window asks. The others wait for its answer.
    private func ask(_ host: String, _ link: Link) {
        guard let question = link.question else { return }
        for (index, desk) in link.desks.enumerated() { desk.post(index == 0 ? question : ["source": host, "waiting": true]) }
    }
    func answer(_ host: String, _ id: Int, _ text: String) {
        guard let link = links[host] else { return }
        link.question = nil
        link.ssh.answer(id, text)
        for desk in link.desks.dropFirst() { desk.post(["source": host, "waiting": false]) }
    }
    private func lose(_ host: String, _ error: String) {
        guard let link = links.removeValue(forKey: host) else { return }
        link.ssh.stop()
        for desk in link.desks { desk.post(["source": host, "lost": error]) }
    }
    // The connection closes when no window uses it any more.
    private func leave(_ desk: Desk, _ host: String) {
        guard let link = links[host], let index = link.desks.firstIndex(where: { $0 === desk }) else { return }
        link.desks.remove(at: index)
        if link.desks.isEmpty {
            links[host] = nil
            link.ssh.stop()
        } else if link.ready {
            try? link.ssh.request(Data("{\"id\":\(desk.slot),\"op\":\"leave\"}".utf8))
        } else if index == 0 { ask(host, link) }
    }
    func leaveAll(_ desk: Desk) { for host in Array(links.keys) { leave(desk, host) } }
    func disconnect(_ desk: Desk, _ host: String) {
        leave(desk, host)
        if links[host] == nil { remembered[host] = nil }
    }
    func request(_ desk: Desk, _ host: String, _ line: Data) throws {
        guard let link = links[host], link.desks.contains(where: { $0 === desk }) else { throw Failure("SSH 连接已断开。", "SSH is disconnected.") }
        try link.ssh.request(line)
    }

    // MARK: Menu and page files

    // Command+C, Command+V and the like only work in a Mac app through its menu.
    func buildMenu() {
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
            (App.tr("新建窗口", "New Window"), #selector(newWindow), "n", .command), nil,
            (App.tr("最小化", "Minimize"), #selector(NSWindow.performMiniaturize(_:)), "m", .command),
            (App.tr("缩放", "Zoom"), #selector(NSWindow.performZoom(_:)), "", []),
            (App.tr("进入或退出全屏", "Toggle Full Screen"), #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        NSApp.mainMenu = bar
    }

    @objc func showLicenses() {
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
}

// One window with its page.
final class Desk: NSObject, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler {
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
    let slot: Int, window: NSWindow, web: WKWebView
    private unowned let app: Workspace
    private(set) var badge = 0, loaded = false
    private var asked = false, choosing = false
    private var download: Download?

    init(_ app: Workspace, _ slot: Int, from: Desk?, _ open: Any, at: NSPoint?) {
        self.app = app
        self.slot = slot
        let settings = WKWebViewConfiguration()
        settings.setURLSchemeHandler(app, forURLScheme: Desk.page.scheme!)
        settings.websiteDataStore = app.store
        // The page looks after the connections, so it must keep running while the window is closed.
        if #available(macOS 14.0, *) { settings.preferences.inactiveSchedulingPolicy = .none }
        web = PageView(frame: .zero, configuration: settings)

        let screen = at.flatMap { point in NSScreen.screens.first { $0.frame.contains(point) } } ?? from?.window.screen ?? NSScreen.main
        let area = screen?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        var size = NSSize(width: min(1360, area.width * 0.92), height: min(860, area.height * 0.91))
        if let from = from, !from.window.styleMask.contains(.fullScreen) { size = from.web.frame.size }
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        super.init()
        web.underPageBackgroundColor = .white
        web.uiDelegate = self
        web.navigationDelegate = self
        settings.userContentController.add(self, name: "desk")
        prepare(open)
        window.delegate = self
        window.title = App.name
        window.appearance = NSAppearance(named: .aqua)
        window.contentMinSize = NSSize(width: 770, height: 480)
        window.isReleasedWhenClosed = false
        window.tabbingMode = .disallowed
        window.contentView = web
        if let from = from {
            // A dropped tab lands under the pointer. Otherwise step aside from the first window.
            var frame = window.frame
            frame.size.width = min(frame.width, area.width)
            frame.size.height = min(frame.height, area.height)
            let corner = at.map { NSPoint(x: $0.x - 330, y: $0.y + 50) } ?? NSPoint(x: from.window.frame.minX + 28, y: from.window.frame.maxY - 28)
            frame.origin.x = max(area.minX, min(corner.x, area.maxX - frame.width))
            frame.origin.y = max(area.minY, min(corner.y, area.maxY) - frame.height)
            window.setFrame(frame, display: false)
        } else {
            window.center()
            if App.testData == nil { window.setFrameAutosaveName("Desk") }
        }
        web.load(URLRequest(url: Desk.page))
    }
    // What the page finds before its own scripts run.
    private func prepare(_ open: Any) {
        let scripts = web.configuration.userContentController
        scripts.removeAllUserScripts()
        for source in [Desk.adapter, "window.deskWindow = " + Desk.json(["slot": slot, "open": open] as [String: Any])] {
            scripts.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
    }

    func windowDidBecomeKey(_ notification: Notification) { app.used(self) }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if app.desks.count == 1 || !loaded || asked { return true }
        // The page knows about unsent drafts. A second click does not wait for it.
        asked = true
        post(["closing": true])
        return false
    }
    func windowWillClose(_ notification: Notification) {
        if app.desks.count == 1 { return }
        app.closed(self)
        cancelDownload()
        web.configuration.userContentController.removeScriptMessageHandler(forName: "desk")
        // AppKit still uses the window until this call returns.
        DispatchQueue.main.async { withExtendedLifetime(self) {} }
    }
    func cancelDownload() {
        download?.cancel()
        download = nil
    }

    // MARK: Page

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url == Desk.page && action.navigationType == .other ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        app.leaveAll(self)
        app.endDrag()
        asked = false
        loaded = false
        prepare([String: Any]())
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

    // MARK: Messages

    static func json(_ value: Any) -> String {
        String(decoding: (try? JSONSerialization.data(withJSONObject: value, options: .fragmentsAllowed)) ?? Data("null".utf8), as: UTF8.self)
    }
    func post(_ message: [String: Any]) { post(Desk.json(message)) }
    func post(_ text: String) {
        web.callAsyncJavaScript("deskMessage(text)", arguments: ["text": text], in: nil, in: .page, completionHandler: nil)
    }
    private func finish(_ id: Int, _ value: Any = true) { post(["id": id, "ok": true, "value": value]) }
    private func fail(_ id: Int, _ error: Error) { post(["id": id, "ok": false, "error": error.localizedDescription]) }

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
                app.buildMenu()
                return
            case "zoom":
                guard let factor = packet["factor"] as? Double, (0.5...2).contains(factor) else { return }
                web.pageZoom = factor
                post(["zoom": factor])
            case "badge":
                badge = packet["count"] as? Int ?? 0
                window.title = badge > 0 ? "\(App.name) · \(badge)" + App.tr(" 项已报告完成", badge == 1 ? " task reported complete" : " tasks reported complete") : App.name
                app.updateBadge()
                finish(id)
            case "profiles":
                loaded = true
                finish(id, Profiles.load().map { ["Key": $0.name, "Value": $0.command] })
            case "saveProfile", "removeProfile":
                if app.inUse(host) { throw Failure("请先断开此连接。", "Disconnect from this server first.") }
                try Profiles.save(host, type == "saveProfile" ? string("command") : nil, replace: packet["replace"] as? Bool ?? false)
                app.tell(except: self, ["profilesChanged": true])
                finish(id)
            case "connect":
                do { try app.connect(self, host, string("command"), quiet: packet["quiet"] as? Bool ?? false) } catch {
                    post(["source": host, "lost": error.localizedDescription])
                }
            case "disconnect": app.disconnect(self, host)
            case "answer": app.answer(host, packet["ask"] as? Int ?? 0, string("text"))
            case "call": try app.request(self, host, Data(text.utf8))
            case "newWindow":
                _ = try app.open(from: self, packet["open"] ?? [String: Any](), at: nil)
                finish(id)
            case "drag": app.drag(self, string("name"), all: packet["all"] as? Bool ?? false)
            case "dragEnd": app.endDrag()
            case "drop": finish(id, try app.drop(self, packet["open"] ?? [String: Any](), all: packet["all"] as? Bool ?? false))
            case "closeWindow": if app.desks.count > 1 { window.close() }
            case "keepWindow": asked = false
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
                try current.commit(packet["length"] as? Int ?? -1)
                download = nil
                finish(id)
            case "abort":
                if download?.key == string("key") {
                    download?.cancel()
                    download = nil
                }
                finish(id)
            case "author":
                NSWorkspace.shared.open(URL(string: "https://github.com/nuskonghou")!)
                finish(id)
            case "about":
                app.showLicenses()
                finish(id)
            default: throw Failure("未知请求。", "Unknown request.")
            }
        } catch { fail(id, error) }
    }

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
        app.choosePlace(for: name.replacingOccurrences(of: "[/:\\x00-\\x1f]", with: "_", options: .regularExpression), in: window) { place in
            self.choosing = false
            guard let place = place else { return self.finish(id, false) }
            do {
                self.download = try Download(key, to: place, length: length)
                self.finish(id)
            } catch { self.fail(id, error) }
        }
    }
}
