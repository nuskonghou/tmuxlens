// Drives the shipping Mac windows against a real SSH server, with real key presses.
// Built together with src/macos/Desk.swift and Connection.swift by run.sh.
import AppKit
import WebKit

struct Problem: Error, CustomStringConvertible {
    let description: String
    init(_ text: String) { description = text }
}

func shell(_ command: String) -> String {
    let process = Process(), pipe = Pipe()
    process.executableURL = URL(fileURLWithPath: "/bin/bash")
    process.arguments = ["-c", command]
    process.standardOutput = pipe
    try? process.run()
    let data = pipe.fileHandleForReading.readDataToEndOfFile()
    process.waitUntilExit()
    return String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
}

// WebKit asks the system, not the event, which buttons are down. This answers for a mouse that is not there.
enum Mouse {
    static var held = 0
    static func takeOver() {
        let answer: @convention(block) (AnyObject) -> Int = { _ in Mouse.held }
        method_setImplementation(class_getClassMethod(NSEvent.self, NSSelectorFromString("pressedMouseButtons"))!, imp_implementationWithBlock(answer))
    }
}

final class Robot: Workspace {
    let settings = ProcessInfo.processInfo.environment
    var place: URL?
    var count = 0
    // The window under test, and where the pointer is on the screen.
    var desk: Desk!
    var window: NSWindow { desk.window }
    var web: WKWebView { desk.web }
    var spot = NSPoint.zero

    override var pointer: NSPoint { spot }
    override func choosePlace(for name: String, in window: NSWindow, _ done: @escaping (URL?) -> Void) { done(place) }

    override func applicationDidFinishLaunching(_ notification: Notification) {
        super.applicationDidFinishLaunching(notification)
        Mouse.takeOver()
        desk = desks[0]
        web.configuration.userContentController.addUserScript(WKUserScript(source: """
        window.problems = [];
        addEventListener('error', e => {
            // A notice, not a fault: the terminal resized while drawing and finishes in the next frame.
            if (!/^ResizeObserver loop/.test(e.message)) problems.push('error: ' + (e.message || e.target?.src || e.target?.href));
        }, true);
        addEventListener('unhandledrejection', e => problems.push('rejected: ' + e.reason));
        addEventListener('securitypolicyviolation', e => problems.push('csp: ' + e.violatedDirective + ' ' + e.blockedURI));
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web.load(URLRequest(url: Desk.page))
        Task { @MainActor in
            do {
                try await run()
                try "PASS".write(toFile: settings["TEST_RESULT"]!, atomically: true, encoding: .utf8)
                print("All window checks passed.")
                NSApp.terminate(nil)
            } catch {
                print("FAILED: \(error)")
                await picture("failed")
                _ = shell("screencapture -x '\(settings["TEST_SHOTS"]!)/failed-screen.png'")
                print("state:", (try? await js("return JSON.stringify({problems: window.problems, moves: window.moves, online: current.online, connecting: current.connecting, error: current.error, tabs: tabs.length, toast: $('toast').textContent, dialogs: [...document.querySelectorAll('dialog[open]')].map(d => d.id + ': ' + d.innerText), focus: document.activeElement?.id || document.activeElement?.className, term: document.querySelector('.xterm-rows')?.innerText.trim().slice(-600)})")) ?? "unavailable")
                exit(1)
            }
        }
    }

    // MARK: Tools

    @discardableResult
    func js(_ body: String, _ arguments: [String: Any] = [:]) async throws -> Any? {
        try await web.callAsyncJavaScript(body, arguments: arguments, in: nil, contentWorld: .page)
    }
    func holds(_ condition: String) async throws -> Bool { try await js("return !!(\(condition))") as? Bool == true }
    func until(_ what: String, _ condition: String, _ seconds: Double = 25) async throws {
        let start = Date(), limit = start.addingTimeInterval(seconds)
        while Date() < limit {
            if (try? await holds(condition)) == true { print("ok  ", what, String(format: "%.1fs", Date().timeIntervalSince(start))); return }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        throw Problem("\(what): \(condition)")
    }
    func check(_ what: String, _ good: Bool, _ detail: Any? = nil) throws {
        if !good { throw Problem("\(what) \(detail ?? "")") }
        print("ok  ", what)
    }
    func picture(_ name: String) async {
        count += 1
        guard let image = try? await web.takeSnapshot(configuration: nil), let tiff = image.tiffRepresentation,
              let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) else { return print("no picture:", name) }
        try? png.write(to: URL(fileURLWithPath: settings["TEST_SHOTS"]!).appendingPathComponent(String(format: "%02d-%@.png", count, name)))
    }

    static let codes: [Character: UInt16] = {
        var codes: [Character: UInt16] = ["\r": 36, "\t": 48, " ": 49, "\u{1b}": 53]
        for (row, start) in [("asdfhgzxcv", 0), ("bqweryt123465=97-80]ou[ip", 11)] {
            for (index, character) in row.enumerated() { codes[character] = UInt16(start + index) }
        }
        for (character, code) in ["l": 37, "j": 38, "'": 39, "k": 40, ";": 41, "\\": 42, ",": 43, "/": 44, "n": 45, "m": 46, ".": 47] as [Character: UInt16] { codes[character] = code }
        return codes
    }()
    static let shifted: [Character: Character] = ["$": "4", "(": "9", ")": "0", "+": "=", "\"": "'", "_": "-"]

    func press(_ character: Character, _ flags: NSEvent.ModifierFlags = []) async throws {
        var plain = character, flags = flags, text = String(character)
        if let base = Robot.shifted[character] { plain = base; flags.insert(.shift) }
        if flags.contains(.control), let ascii = character.asciiValue, character.isLetter { text = String(UnicodeScalar(ascii & 31)) }
        if character == "\t" && flags.contains(.shift) { text = "\u{19}" }
        for type in [NSEvent.EventType.keyDown, .keyUp] {
            NSApp.postEvent(NSEvent.keyEvent(with: type, location: .zero, modifierFlags: flags, timestamp: ProcessInfo.processInfo.systemUptime,
                                             windowNumber: window.windowNumber, context: nil, characters: text,
                                             charactersIgnoringModifiers: flags.contains(.control) ? String(character) : text,
                                             isARepeat: false, keyCode: Robot.codes[plain]!)!, atStart: false)
        }
        try await Task.sleep(nanoseconds: 25_000_000)
    }
    func type(_ text: String) async throws { for character in text { try await press(character) } }

    // Drags with the left button from the middle of an element to a place on the page.
    func drag(_ element: String, to end: NSPoint) async throws {
        guard let middle = try await js("const r = \(element).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]") as? [Double] else { throw Problem("no \(element)") }
        try await js("window.moves = []; for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) addEventListener(type, e => moves.push([type, e.buttons, Math.round(e.clientX), Math.round(e.clientY)].join(' ')), true)")
        let start = NSPoint(x: middle[0], y: middle[1]), half = NSPoint(x: (start.x + end.x) / 2, y: (start.y + end.y) / 2)
        for (type, at) in [(NSEvent.EventType.leftMouseDown, start), (.leftMouseDragged, half), (.leftMouseDragged, end), (.leftMouseUp, end)] {
            // After a quick drop, the button is already up when the last move is handled.
            Mouse.held = type == .leftMouseDown || at == half ? 1 : 0
            NSApp.postEvent(NSEvent.mouseEvent(with: type, location: NSPoint(x: at.x, y: web.bounds.height - at.y), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                               windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1)!, atStart: false)
            try await Task.sleep(nanoseconds: 150_000_000)
        }
    }
    func windows(_ number: Int) async throws {
        for _ in 0..<100 where desks.count != number { try await Task.sleep(nanoseconds: 100_000_000) }
        try check("\(number) window(s)", desks.count == number, desks.count)
    }

    let terminal = "document.querySelector('.xterm-rows').innerText.replace(/\\u00a0/g,' ')"

    func connect(_ command: String) async throws {
        try await js("$('shell').hidden = true; $('start').hidden = false; $('quickCommand').value = command; $('quickHost').requestSubmit()", ["command": command])
    }
    func trustHost(_ name: String) async throws {
        try await until("asks to trust \(name)", "$('login').open && $('loginField').hidden && $('loginDetail').textContent.includes('SHA256:')")
        await picture("trust")
        try await js("$('loginSubmit').click()")
    }

    // MARK: The walk

    func run() async throws {
        let user = settings["TEST_USER"]!, work = settings["TEST_WORK"]!, address = "\(user)@127.0.0.1"

        try await until("page loads", "document.readyState === 'complete' && typeof TmuxUI === 'object' && window.problems")
        try await until("fonts and pictures load", "document.fonts.check('12px KaTeX_Main') || (document.fonts.load('12px KaTeX_Main'), false)")
        try await until("pictures are complete", "[...document.images].every(i => i.naturalWidth > 0)")
        try check("text cannot be selected by accident", await holds("getComputedStyle(document.body).webkitUserSelect === 'none'"))
        try check("random identifiers", await holds("crypto.randomUUID().length === 36"))
        try check("shortcuts use Command", await holds("mac && $('addTab').title.includes('⌘T') && $('shortcuts').innerHTML.includes('⌘ T')"), try await js("return $('addTab').title"))
        try await js("document.querySelector('[data-locale=zh]').click()")
        await picture("start-zh")
        try check("menu follows the language", NSApp.mainMenu?.item(at: 1)?.submenu?.title == "编辑")
        try await js("document.querySelector('[data-locale=en]').click()")
        await picture("start")
        for bad in ["ssh -L 1:a:2 host", "ssh host ls", "ssh 'host", "ssh -p 70000 host", "ssh -i '$(x)' host", ""] {
            let refused = try await js("try { await local('saveProfile', {cluster: 'bad', command, replace: false}); return false } catch (e) { return e.message.length > 5 }", ["command": bad]) as? Bool
            try check("refuses \(bad.isEmpty ? "an empty command" : bad)", refused == true)
        }

        try await js("window.marker = 1; location.reload(); location.href = 'https://example.com/'")
        try await Task.sleep(nanoseconds: 800_000_000)
        try check("the page cannot reload or leave", await holds("window.marker === 1 && location.protocol === 'tmuxlens:'"))

        // Host key, wrong password, right password.
        try await connect("ssh -p 2222 \(address)")
        try await trustHost(address)
        try await until("asks for the password", "$('login').open && !$('loginField').hidden && $('loginInput').type === 'password'")
        await picture("password")
        try await js("$('loginInput').value = 'wrong'; $('loginSubmit').click()")
        try await until("says that the password was wrong", "$('login').open && $('loginError').textContent")
        try await js("$('loginInput').value = password; $('loginSubmit').click()", ["password": settings["TEST_PASSWORD"]!])
        try await until("signs in", "current.online", 60)
        try check("tmux is found", await holds("current.tmux"))

        // A session, typed and pasted text, copying, Ctrl+C.
        try check("the window has the keyboard", window.isKeyWindow && window.firstResponder === web, window.firstResponder)
        try await press("t", .command)
        try await until("Command+T opens the dialog", "$('creation').open")
        try await type("mac-test")
        try await until("typing reaches the field", "$('sessionName').value === 'mac-test'")
        try await press("\r")
        try await until("the terminal is ready", "active?.raw && ConsolePane.isReady()")
        try await type("echo sum-$((40+2))\r")
        try await until("the shell answers", "\(terminal).includes('sum-42')")
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString("echo 中文-粘贴 'a--b'", forType: .string)
        try await press("v", .command)
        try await until("Command+V pastes Chinese", "\(terminal).includes(\"echo 中文-粘贴 'a--b'\")")
        try await press("\r")
        try await until("the shell prints it", "\(terminal).split('中文-粘贴').length > 2")
        await picture("terminal")
        try await press("a", .command)
        try await press("c", .command)
        try await Task.sleep(nanoseconds: 600_000_000)
        try check("Command+C copies from the terminal", NSPasteboard.general.string(forType: .string)?.contains("sum-42") == true, NSPasteboard.general.string(forType: .string))
        try await js("ConsolePane.focus()")
        try await type("sleep 90\r")
        try await until("a command is running", "active.pane.cmd === 'sleep'")
        try await press("c", .control)
        try await until("Ctrl+C stops it", "active.pane.cmd !== 'sleep'")

        // Tabs.
        try await press("d", .command)
        try await until("Command+D opens another terminal", "tabs.length === 2 && active === tabs[1] && ConsolePane.isReady()")
        try await press("\t", .control)
        try await until("Ctrl+Tab switches", "active === tabs[0]")
        try await press("2", .command)
        try await until("Command+2 switches", "active === tabs[1] && ConsolePane.isReady()")
        try await press("p", [.command, .shift])
        try await until("Shift+Command+P finds tabs", "$('switcher').open")
        try await press("\u{1b}")
        try await until("Esc closes it", "!$('switcher').open")
        try await press("/", .command)
        try await until("Command+/ shows the shortcuts", "$('shortcuts').open")
        await picture("shortcuts")
        try await press("\u{1b}")
        try await until("Esc closes them", "!$('shortcuts').open")
        try await press("w", .command)
        try await until("Command+W closes the tab", "tabs.length === 1 && active === tabs[0] && ConsolePane.isReady()")
        try check("the window stays open", window.isVisible)

        // The whole window grows and shrinks.
        let width = try await js("return innerWidth") as? Double ?? 0
        try await press("=", .command)
        try await press("=", .command)
        try await until("Command and + enlarge the page", "Math.abs(innerWidth * 1.25 - \(width)) < 3 && localStorage.getItem('panedesk.zoom') === '1.25'")
        try await until("the terminal follows", "ConsolePane.isReady() && $('terminalScroll').clientWidth < innerWidth")
        await picture("zoomed")
        for _ in 0..<3 { try await press("-", .command) }
        try await until("Command and - shrink it", "Math.abs(innerWidth * 0.9 - \(width)) < 3")
        try await press("0", .command)
        try await until("Command+0 resets it", "Math.abs(innerWidth - \(width)) < 2")

        // Files in both directions, a pasted picture.
        var bytes = [UInt8](repeating: 0, count: 700_001)
        arc4random_buf(&bytes, bytes.count)
        let original = Data(bytes)
        try await js("filePanel(true)")
        try await until("the file list opens", "current.folder && !$('upload').disabled")
        try await js("const raw = Uint8Array.from(atob(data), c => c.charCodeAt(0)); await upload([new File([raw], '结果 1.bin')], false)", ["data": original.base64EncodedString()])
        try await until("the upload is listed", "$('entries').innerText.includes('结果 1.bin') && !transfer")
        await picture("files")
        place = URL(fileURLWithPath: work).appendingPathComponent("saved 文件.bin")
        for round in ["saves", "replaces"] {
            try await js("await download('结果 1.bin', current.home + '/结果 1.bin')")
            try check("the download \(round) the same bytes", (try? Data(contentsOf: place!)) == original)
            try Data("old".utf8).write(to: place!)
        }
        place = nil
        try await js("await download('结果 1.bin', current.home + '/结果 1.bin')")
        try check("a canceled save changes nothing", (try? Data(contentsOf: URL(fileURLWithPath: work + "/saved 文件.bin"))) == Data("old".utf8))
        let image = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 8, pixelsHigh: 8, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        try await js("filePanel(false); ConsolePane.focus()")
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setData(image.representation(using: .png, properties: [:])!, forType: .png)
        try await press("v", .command)
        try await until("a pasted screenshot is uploaded", "active.uploaded.length === 1 && /\\.png/.test(active.uploaded[0])")

        // Shell panes only offer native terminal input, even after a view shortcut.
        try await js("setMode(false); ConsolePane.focus()")
        try check("a shell stays in Terminal", await holds("active.raw && $('modes').hidden && $('stage').hidden"))
        try await type("echo \"sent\" --ok 'x'")
        try await until("quotes and dashes stay as typed", "\(terminal).includes(`echo \"sent\" --ok 'x'`)")
        try await press("\r")
        try await until("Enter sends to the shell", "\(terminal).includes('sent --ok x')")

        // Scrolling up reads earlier output.
        let shows = { (row: String) in "[...document.querySelectorAll('.xterm-rows > div')].some(r => r.textContent.trim() === '\(row)')" }
        let first = shows("1"), last = shows("1500")
        try await type("seq 1500\r")
        try await until("a long output ends", last)
        try await js("window.swipe = setInterval(() => document.querySelector('.xterm-screen').dispatchEvent(new WheelEvent('wheel', {deltaY: -120, bubbles: true, cancelable: true})), 16)")
        try await until("scrolling up reaches the first row", "$('terminalScroll').scrollTop === 0 && \(first)")
        try await js("clearInterval(swipe)")
        await picture("scrollback")

        // The conversation view, the model panel and a command menu, with the stand-in agent from run.sh.
        try await type("clear; claude\r")
        try await until("an agent opens as a conversation", "!active.raw && $('output').querySelector('.katex') && $('output').innerText.includes('质能关系') && !$('modelButton').disabled")
        await picture("conversation")
        try await js("$('modelButton').click()")
        try await until("the model panel opens", "!$('modelPanel').hidden && $('modelPanel').querySelectorAll('.agentOption').length === 2")
        await picture("models")
        try await press("\r")
        try await until("Enter picks the model", "$('modelPanel').hidden && $('output').innerText.includes('已选择 Default')")
        try await press("f", .command)
        try await type("default")
        try await until("Command+F finds text", "/^1 \\/ \\d/.test($('findCount').textContent)")
        try await press("\u{1b}")
        try await until("Esc closes the search", "$('findBar').hidden")

        // A command with a menu is finished in the terminal.
        try await js("$('draft').focus()")
        try await type("/permissions")
        try await until("typing / lists the commands", "!$('agentMenu').hidden && $('menuRows').innerText.includes('/permissions')")
        try await press("\r")
        try await until("its menu opens in the terminal", "active.raw && ConsolePane.isReady() && \(terminal).includes('Add a new rule')")
        await picture("command-menu")
        try await press("\r")
        try await until("the conversation returns by itself", "!active.raw && $('output').innerText.includes('已添加规则')")
        try await js("setMode(true)")
        try await until("the terminal is back", "active.raw && ConsolePane.isReady()")
        try await press("c", .control)
        try await until("the agent ends", "!active.pane.agent && ConsolePane.isReady()")

        // Closing the window keeps the connection. The Dock brings the window back.
        try await type("sleep 3; echo later-$((40+3))\r")
        try await until("a slow command is running", "active.pane.cmd === 'sleep'")
        window.performClose(nil)
        try check("the window closes", !window.isVisible)
        try await Task.sleep(nanoseconds: 5_000_000_000)
        try check("the app is still running without a window", NSApp.isRunning && !window.isVisible)
        let away = try await js("return (await rpc(active.server, 'snapshot', {...identity(active.pane), lines: 50, tag: ''})).text") as? String
        try check("the server still answers", away?.contains("later-43") == true, away)
        // The event that a click in the Dock sends.
        let click = NSAppleEventDescriptor(eventClass: AEEventClass(kCoreEventClass), eventID: AEEventID(kAEReopenApplication),
                                           targetDescriptor: NSAppleEventDescriptor.currentProcess(),
                                           returnID: AEReturnID(kAutoGenerateReturnID), transactionID: AETransactionID(kAnyTransactionID))
        _ = try click.sendEvent(options: .noReply, timeout: 5)
        try await until("the Dock brings the window back", "!document.hidden && current.online && ConsolePane.isReady() && \(terminal).includes('later-43')")
        try check("with the keyboard", window.isVisible && window.isKeyWindow && window.firstResponder === web, window.firstResponder)
        try await type("echo back-$((40+4))\r")
        try await until("typing goes on", "\(terminal).includes('back-44')")

        // A tab dragged out becomes a window of its own on the same connection, and goes back.
        let firstDesk = desk!
        try await press("d", .command)
        try await until("a second tab", "tabs.length === 2 && active === tabs[1] && ConsolePane.isReady()")
        spot = NSPoint(x: window.frame.midX, y: window.frame.minY - 5)
        try await drag("document.querySelectorAll('.tab')[1]", to: NSPoint(x: 500, y: web.bounds.height + 40))
        try await windows(2)
        try await until("the tab left", "tabs.length === 1")
        desk = desks.first { $0 !== firstDesk }!
        try await until("it is ready in the new window", "current.online && tabs.length === 1 && active.raw && ConsolePane.isReady()")
        try check("over the same connection", await holds("!$('login').open"))
        try await js("ConsolePane.focus()")
        try await type("echo moved-$((40+5))\r")
        try await until("typing works there", "\(terminal).includes('moved-45')")
        await picture("second-window")
        // The new window stands further right, so this strip belongs to the first one.
        spot = NSPoint(x: firstDesk.window.frame.minX + 15, y: firstDesk.window.frame.midY)
        try check("both windows are visible", window.frame.minX > spot.x, window.frame)
        try await drag("document.querySelector('.tab')", to: NSPoint(x: 500, y: 400))
        desk = firstDesk
        try await windows(1)
        try await until("the tab came back", "tabs.length === 2 && active === tabs[1] && ConsolePane.isReady() && \(terminal).includes('moved-45')")

        // Command+N opens an empty window. Closing it leaves the first one connected.
        try await press("n", .command)
        try await windows(2)
        desk = desks.first { $0 !== firstDesk }!
        try await until("it shows the same server", "current.online && tabs.length === 0")
        window.performClose(nil)
        desk = firstDesk
        try await windows(1)
        try check("the first window is still connected", await holds("current.online"))
        window.makeKeyAndOrderFront(nil)

        // A question from the page becomes a sheet.
        // The script cannot report back while the question is open, so do not wait for it.
        web.evaluateJavaScript("setTimeout(() => { window.agreed = confirm('Continue?') }, 50); 0", completionHandler: nil)
        for _ in 0..<50 where window.attachedSheet == nil { try await Task.sleep(nanoseconds: 100_000_000) }
        _ = shell("screencapture -x '\(settings["TEST_SHOTS"]!)/window-sheet.png'")
        window.attachedSheet?.defaultButtonCell?.performClick(nil)
        try await until("the sheet answers the page", "window.agreed === true")

        // A dropped connection comes back without asking.
        _ = shell("sudo pkill -KILL -u \(user) -f sshd")
        try await until("notices the drop", "!current.online", 15)
        try await until("reconnects by itself", "current.online", 40)
        try check("without a dialog", await holds("!$('login').open && !$('failure').open"))

        // A key with a passphrase, in a folder with a space.
        try await connect("ssh -p 2222 -i \"\(work)/my key\" \(user)@localhost")
        try await trustHost("localhost")
        try await until("asks for the passphrase", "$('login').open && $('loginLabel').textContent.includes('my key')")
        try await js("$('loginInput').value = 'open sesame'; $('loginSubmit').click()")
        try await until("the key signs in", "current.online && current.command.includes('my key')", 60)

        // Aliases from ssh config: a ProxyCommand, and a connection that Terminal already shares.
        try await connect("proxied")
        try await until("a ProxyCommand alias connects", "current.online && current.command === 'proxied'", 60)
        try check("the proxy is running", !shell("pgrep -f 'nc 127.0.0.1 2222'").isEmpty)
        try await js("disconnect()")
        for _ in 0..<40 where !shell("pgrep -f 'nc 127.0.0.1 2222'").isEmpty { try await Task.sleep(nanoseconds: 100_000_000) }
        try check("disconnecting stops ssh and its proxy", shell("pgrep -f 'nc 127.0.0.1 2222'").isEmpty)
        // Stands in for a Terminal window that is already signed in.
        _ = shell("ssh -fN -o ControlMaster=yes -o PreferredAuthentications=publickey -i '\(work)/plain' shared >/dev/null 2>&1")
        try await connect("shared")
        try await until("an existing shared connection needs no password", "current.online && current.command === 'shared'", 60)

        // One popup when ssh cannot connect.
        try await connect("ssh -p 2 nobody@127.0.0.1")
        try await until("a failure shows what ssh said", "$('failure').open && /refused/i.test($('failureDetail').textContent)")
        await picture("failure")
        try await js("$('failureClose').click()")

        let saved = Profiles.load().map(\.command)
        try check("connections are saved in order", saved.first == "ssh -p 2222 \(address)" && saved.last == "ssh -p 2 nobody@127.0.0.1" && saved.count == 5, saved)
        let problems = try await js("return problems.join('\\n')") as? String
        try check("no script or policy errors", problems == "", problems)
    }
}

MainActor.assumeIsolated {
    if ProcessInfo.processInfo.environment[Connection.variable] != nil { exit(App.run()) }
    setvbuf(stdout, nil, _IOLBF, 0)  // Keep the last line even if the test is stopped.
    App.start(Robot())
}
