import Foundation

struct Failure: LocalizedError {
    let errorDescription: String?
    init(_ zh: String, _ en: String) { errorDescription = App.tr(zh, en) }
}

func matches(_ text: String, _ pattern: String) -> Bool {
    text.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil
}

// Parse a small subset of ssh syntax. No shell, additional command, or arbitrary -o flags.
// Keep the rules in step with ParseSsh in src/windows/Desk.cs.
enum SshCommand {
    static func parse(_ command: String) throws -> [String] {
        if command.trimmingCharacters(in: .whitespaces).isEmpty || command.count > 1024 || matches(command, "[\\x00-\\x1f]") {
            throw Failure("请填写单行 SSH 命令。", "Enter a single-line SSH command.")
        }
        var words = try split(command)
        if let first = words.first, matches(first, "\\A(?:/usr/bin/)?ssh\\z") { words.removeFirst() }
        let address = "(?:[A-Za-z0-9_][A-Za-z0-9_.+-]*@)?(?:[A-Za-z0-9_][A-Za-z0-9_.-]*|\\[[0-9a-fA-F:.]+\\]|[0-9a-fA-F]*:[0-9a-fA-F:.]+)"
        var parts: [String] = [], target: String?
        while !words.isEmpty {
            let word = words.removeFirst()
            if !word.hasPrefix("-") {
                if target != nil || !matches(word, "\\A\(address)\\z") {
                    throw Failure("请只填写 SSH 地址和连接选项，不能附加远程命令。", "Enter only the SSH destination and connection options. Remove any remote command.")
                }
                target = word
                continue
            }
            let flag = String(word.prefix(2))
            guard ["-p", "-J", "-l", "-i"].contains(flag) else {
                throw Failure("支持 -p、-J、-l 和 -i。其他参数请写入本机 SSH config 后使用别名。", "Supported options are -p, -J, -l and -i. For other options, define a host alias in your local SSH config.")
            }
            let value = word.count > 2 ? String(word.dropFirst(2)) : words.isEmpty ? "" : words.removeFirst()
            let good: Bool
            switch flag {
            case "-p": good = matches(value, "\\A[0-9]{1,5}\\z") && (1...65535).contains(Int(value) ?? 0)
            case "-l": good = matches(value, "\\A[A-Za-z0-9_][A-Za-z0-9_.+-]*\\z")
            case "-J": good = value.components(separatedBy: ",").allSatisfy { matches($0, "\\A\(address)(?::[0-9]{1,5})?\\z") }
            default: good = !value.isEmpty && !value.hasPrefix("-") && value.rangeOfCharacter(from: CharacterSet(charactersIn: "\"%|<>*?$\\")) == nil
            }
            if !good { throw Failure("请检查 \(flag) 的值。", "Check the value of \(flag).") }
            parts += [flag, value]
        }
        guard let target = target else { throw Failure("请填写服务器别名或 user@host。", "Enter a host alias or user@host.") }
        return parts + [target]
    }

    private static func split(_ command: String) throws -> [String] {
        let pattern = try NSRegularExpression(pattern: "\"([^\"]*)\"|'([^']*)'|([^ '\"\\t]+)|.")
        let text = command as NSString
        return try pattern.matches(in: command, range: NSRange(location: 0, length: text.length)).compactMap { match in
            for group in 1...3 where match.range(at: group).location != NSNotFound { return text.substring(with: match.range(at: group)) }
            if text.substring(with: match.range) == " " { return nil }
            throw Failure("请检查 SSH 命令中的引号。", "Check the quotation marks in the SSH command.")
        }
    }

    // Join remote.sh into one argument that any login shell passes to sh unchanged.
    static func bootstrap() -> String {
        let lines = String(decoding: App.asset("remote.sh"), as: UTF8.self).components(separatedBy: "\n")
            .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty && !$0.hasPrefix("#") }
        return "sh -c '" + lines.joined(separator: " ") + "'"
    }
}

// Pass on whatever arrives, until the other side closes.
func readAll(_ fd: Int32, _ use: (ArraySlice<UInt8>) -> Void) {
    var chunk = [UInt8](repeating: 0, count: 65536)
    while true {
        let count = Darwin.read(fd, &chunk, chunk.count)
        if count > 0 { use(chunk[0..<count]) } else if count == 0 || errno != EINTR { return }
    }
}

// The private channel between this window and the copy of the program that ssh starts to ask a question.
enum LocalSocket {
    private static func open(_ path: String, _ action: (Int32, UnsafePointer<sockaddr>, socklen_t) -> Int32) -> Int32? {
        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        let bytes = Array(path.utf8) + [0]
        guard bytes.count <= MemoryLayout.size(ofValue: address.sun_path) else { return nil }
        withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: bytes) }
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { return nil }
        _ = fcntl(fd, F_SETFD, FD_CLOEXEC)
        quiet(fd)
        let status = withUnsafePointer(to: &address) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { action(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
        }
        if status == 0 { return fd }
        close(fd)
        return nil
    }
    // A closed peer should be an error to handle here, not a signal that ends the program.
    static func quiet(_ fd: Int32) {
        var on: Int32 = 1
        setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
    }
    static func listen(_ path: String) -> Int32? { open(path) { bind($0, $1, $2) == 0 ? Darwin.listen($0, 4) : -1 } }
    static func connect(_ path: String) -> Int32? { open(path) { Darwin.connect($0, $1, $2) } }
    static func read(_ fd: Int32) -> Data {
        var result = Data()
        readAll(fd) { result.append(contentsOf: $0) }
        return result
    }
    static func write(_ fd: Int32, _ data: Data) {
        var rest = data
        while !rest.isEmpty {
            let count = rest.withUnsafeBytes { Darwin.write(fd, $0.baseAddress, $0.count) }
            if count < 0 && errno == EINTR { continue }
            if count <= 0 { return }
            rest = rest.dropFirst(count)
        }
    }

    // ssh starts this program again (SSH_ASKPASS) when it needs a password, a code or
    // approval for a new host key. The main window answers through a private socket.
    static func ask(_ path: String, _ prompt: String) -> Int32 {
        if ProcessInfo.processInfo.environment["SSH_ASKPASS_PROMPT"] == "none" { return 0 }
        guard let fd = connect(path) else { return 1 }
        write(fd, Data(prompt.utf8))
        shutdown(fd, SHUT_WR)
        let answer = read(fd)
        // The first byte tells an empty answer from a closed window.
        guard answer.first == 1 else { return 1 }
        FileHandle.standardOutput.write(answer.dropFirst() + Data("\n".utf8))
        return 0
    }
}

// Remembered answers live in this process only, so a dropped connection can come back by itself.
final class Answers {
    private let lock = NSLock()
    private var known: [String: String] = [:]
    func recall(_ prompt: String, rejected: Bool) -> String? {
        lock.lock(); defer { lock.unlock() }
        if rejected { known[prompt] = nil }
        return known[prompt]
    }
    func keep(_ typed: [String: String]) {
        lock.lock(); defer { lock.unlock() }
        known.merge(typed) { $1 }
    }
}

final class Connection {
    static let variable = "TMUXLENS_ASK"
    // The bridge splits request ids by the same number.
    static let maxWindows = 64
    private static var serial = 0

    private let process = Process(), input = Pipe(), output = Pipe(), problems = Pipe()
    private let writing = DispatchQueue(label: "tmuxlens.write"), asking = DispatchQueue(label: "tmuxlens.ask")
    private let drained = DispatchSemaphore(value: 0)
    private let lock = NSLock()
    private var closed = false, waiting = 0, errors = Data(), typed: [String: String] = [:]
    private var question = 0, reply: String?, gate: DispatchSemaphore?, silent = false
    private var prompts: DispatchSourceRead?

    // A background retry stays quiet: it never opens a sign-in dialog unasked.
    var quiet: Bool {
        get { locked { silent } }
        set { locked { silent = newValue } }
    }
    // These are called on the main thread. "receive" also says whether the bridge just
    // became ready and which window the packet is for.
    var receive: (Data, Bool, Int) -> Void = { _, _, _ in }
    var ended: (String) -> Void = { _ in }
    var ask: (Int, String, Bool) -> Void = { _, _, _ in }

    private func locked<T>(_ work: () -> T) -> T {
        lock.lock(); defer { lock.unlock() }
        return work()
    }

    func start(_ destination: [String], answers: Answers) throws {
        let socket = try listen(answers)
        process.executableURL = URL(fileURLWithPath: "/usr/bin/ssh")
        // Neutralize config entries meant for interactive logins. An existing shared connection
        // (ControlPath) is still used, so a one-time code typed in Terminal is not asked for again.
        process.arguments = ["-T", "-x", "-C", "-o", "BatchMode=no", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3",
                             "-o", "RemoteCommand=none", "-o", "ClearAllForwardings=yes", "-o", "ControlMaster=no"]
            + destination + [SshCommand.bootstrap()]
        var environment = ProcessInfo.processInfo.environment
        environment["SSH_ASKPASS"] = Bundle.main.executablePath
        environment["SSH_ASKPASS_REQUIRE"] = "force"
        environment[Connection.variable] = socket
        // Apps opened from Finder get a short PATH. A ProxyCommand often comes from Homebrew.
        environment["PATH"] = (environment["PATH"] ?? "/usr/bin:/bin:/usr/sbin:/sbin") + ":/opt/homebrew/bin:/usr/local/bin:/opt/local/bin"
        process.environment = environment
        process.standardInput = input
        process.standardOutput = output
        process.standardError = problems
        _ = fcntl(input.fileHandleForWriting.fileDescriptor, F_SETNOSIGPIPE, 1)
        try process.run()
        // Only send a fixed language flag in the in-memory bridge, never shell arguments.
        let language = App.english ? "TMUXLENS_EN=True\n" : ""
        send((Data(language.utf8) + App.asset("bridge.py")).base64EncodedData())
        Thread.detachNewThread { [self] in readErrors() }
        Thread.detachNewThread { [self] in readLines(answers) }
    }

    private func readErrors() {
        readAll(problems.fileHandleForReading.fileDescriptor) { data in
            locked { errors = (errors + data).suffix(2200) }
        }
        drained.signal()
    }

    private func readLines(_ answers: Answers) {
        var buffer = Data()
        readAll(output.fileHandleForReading.fileDescriptor) { data in
            var rest = data
            while let end = rest.firstIndex(of: 10) {
                buffer.append(contentsOf: rest[..<end])
                handle(buffer, answers)
                buffer = Data()
                rest = rest[(end + 1)...]
            }
            buffer.append(contentsOf: rest)
        }
        if locked({ closed }) { return }
        _ = drained.wait(timeout: .now() + 0.6)
        let error = locked { String(decoding: errors, as: UTF8.self) }.trimmingCharacters(in: .whitespacesAndNewlines)
        report { $0.ended(error.isEmpty ? App.tr("SSH 连接已关闭。", "The SSH connection closed.") : error) }
    }

    private func report(_ work: @escaping (Connection) -> Void) { DispatchQueue.main.async { work(self) } }

    private func handle(_ line: Data, _ answers: Answers) {
        // Fast path for frequent frames. SSH banners and reordered JSON need a field check.
        if line.starts(with: Data("{\"id\":".utf8)) {
            let id = Int(String(decoding: line.dropFirst(6).prefix(18).prefix { (48...57).contains($0) }, as: UTF8.self)) ?? 0
            report { $0.receive(line, false, id % Connection.maxWindows) }
            return
        }
        guard line.first == UInt8(ascii: "{"), let packet = try? JSONSerialization.jsonObject(with: line) as? [String: Any],
              packet["id"] is Int || packet["ready"] is Bool else { return }
        let ready = packet["ready"] as? Bool == true, id = packet["id"] as? Int ?? 0
        if ready {
            // A mistyped password must not be reported as the reason for a later disconnect.
            answers.keep(locked { errors = Data(); return typed })
        }
        report { $0.receive(line, ready, id % Connection.maxWindows) }
    }

    // MARK: Questions from ssh

    private func listen(_ answers: Answers) throws -> String {
        var name = Array((NSTemporaryDirectory() + "tmuxlens-XXXXXX").utf8CString)
        guard mkdtemp(&name) != nil else { throw Failure("无法创建临时文件夹。", "Could not create a temporary folder.") }
        let folder = String(cString: name), path = folder + "/ask"
        guard let listener = LocalSocket.listen(path) else {
            rmdir(folder)
            throw Failure("无法创建登录通道。", "Could not open the sign-in channel.")
        }
        var seen = Set<String>()
        let source = DispatchSource.makeReadSource(fileDescriptor: listener, queue: asking)
        source.setEventHandler { [weak self] in
            let client = accept(listener, nil, nil)
            guard client >= 0 else { return }
            LocalSocket.quiet(client)
            defer { close(client) }
            let prompt = String(decoding: LocalSocket.read(client), as: UTF8.self)
            // The same question twice means that the previous answer was rejected.
            guard let answer = self?.resolve(prompt, again: !seen.insert(prompt).inserted, answers) else { return }
            LocalSocket.write(client, Data([1]) + Data(answer.utf8))
        }
        source.setCancelHandler {
            close(listener)
            unlink(path)
            rmdir(folder)
        }
        prompts = source
        source.resume()
        return path
    }

    private func resolve(_ prompt: String, again: Bool, _ answers: Answers) -> String? {
        let login = matches(prompt, "password|密码") && !matches(prompt, "one-time|otp|code|token|passcode")
        let keep = login || matches(prompt, "passphrase")
        var text = answers.recall(prompt, rejected: again)
        if text == nil {
            if quiet {
                report { $0.ended(App.tr("需要重新登录，请点「重新连接」。", "Sign in again to continue. Select Reconnect.")) }
                return nil
            }
            let next = DispatchSemaphore(value: 0)
            let id: Int? = locked {
                if closed { return nil }
                Connection.serial += 1
                question = Connection.serial
                reply = nil
                gate = next
                return question
            }
            guard let id = id else { return nil }
            report { $0.ask(id, prompt, again) }
            next.wait()
            text = locked { reply }
        }
        if keep, let text = text { locked { typed[prompt] = text } }
        return text
    }

    func answer(_ id: Int, _ text: String) {
        locked {
            guard id == question, let waiting = gate else { return }
            reply = text
            gate = nil
            waiting.signal()
        }
    }

    // MARK: Sending and closing

    private func send(_ line: Data) {
        locked { waiting += 1 }
        writing.async { [self] in
            // If ssh is gone, its own message explains why.
            try? input.fileHandleForWriting.write(contentsOf: line + Data([10]))
            locked { waiting -= 1 }
        }
    }

    func request(_ line: Data) throws {
        if locked({ closed || waiting >= 64 }) { throw Failure("SSH 未连接或请求过多，请稍后重试。", "SSH is disconnected or busy. Try again shortly.") }
        send(line)
    }

    // Closing its input lets the remote helper finish. Anything still running after that is stopped.
    func stop(now: Bool = false) {
        let first: Bool = locked {
            if closed { return false }
            closed = true
            gate?.signal()
            gate = nil
            return true
        }
        guard first else { return }
        prompts?.cancel()
        writing.async { [self] in try? input.fileHandleForWriting.close() }
        if now { return kill() }
        DispatchQueue.global().asyncAfter(deadline: .now() + 1.2) { [self] in kill() }
    }

    private func kill() {
        guard process.isRunning else { return }
        let pid = process.processIdentifier
        // Take a ProxyCommand down with ssh when the two form a group of their own.
        Darwin.kill(getpgid(pid) == pid ? -pid : pid, SIGTERM)
    }
}

