import Foundation
import Network

/// 极简 loopback HTTP 服务器：只绑 127.0.0.1，把 Bundle 内的 `www/` 目录当作站点根。
///
/// 为什么不直接 `loadFileURL`：
/// WKWebView 里的 `file://` 页面属于 "file" 安全域，`localStorage` 的持久性
/// 在各 iOS 版本上表现不一致（偶发被系统清理）。改成 `http://127.0.0.1:<port>`
/// 之后页面就是正常的 http 安全上下文，题库、进度、历史记录都能稳定落盘，
/// 和 Android 壳里 `https://quiz.local/` 映射 assets 的思路一致。
///
/// 只监听回环地址，不会触发 iOS 14+ 的「本地网络」权限弹窗，也不会暴露到局域网。
final class LocalHTTPServer {

    private let root: URL
    private let queue = DispatchQueue(label: "com.zyyjxy.quiz.httpserver")
    private var listener: NWListener?

    private(set) var port: UInt16 = 0

    init(root: URL) {
        self.root = root
    }

    /// 启动服务器并等待系统分配端口，最多等 3 秒。
    ///
    /// 先尝试「把本地端点钉在 127.0.0.1」，不行再退到「限制 loopback 接口」，
    /// 两种都起不来时抛错，由调用方回退到 `file://` 加载。
    @discardableResult
    func start() throws -> UInt16 {
        var lastError: Error?
        for pinEndpoint in [true, false] {
            do {
                let assigned = try startListener(pinEndpoint: pinEndpoint)
                self.port = assigned
                return assigned
            } catch {
                lastError = error
                stop()
            }
        }
        throw lastError ?? NSError(
            domain: "LocalHTTPServer",
            code: 2,
            userInfo: [NSLocalizedDescriptionKey: "本地端口未就绪"]
        )
    }

    private func startListener(pinEndpoint: Bool) throws -> UInt16 {
        let parameters = NWParameters.tcp
        parameters.allowLocalEndpointReuse = true

        if pinEndpoint {
            // 首选：本地端点直接钉在回环地址，绝不监听 0.0.0.0。
            parameters.requiredLocalEndpoint = NWEndpoint.hostPort(
                host: NWEndpoint.Host("127.0.0.1"),
                port: .any
            )
        } else {
            // 备选：限制到 loopback 接口（该接口上的地址就是 127.0.0.1）。
            parameters.requiredInterfaceType = .loopback
        }

        let listener = try NWListener(using: parameters)

        let ready = DispatchSemaphore(value: 0)
        var assigned: UInt16 = 0
        var failure: Error?

        listener.stateUpdateHandler = { state in
            switch state {
            case .ready:
                assigned = listener.port?.rawValue ?? 0
                ready.signal()
            case .failed(let error):
                failure = error
                ready.signal()
            case .cancelled:
                ready.signal()
            default:
                break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            self?.handle(connection)
        }
        listener.start(queue: queue)

        _ = ready.wait(timeout: .now() + 3)

        if let failure {
            listener.cancel()
            throw failure
        }
        guard assigned != 0 else {
            listener.cancel()
            throw NSError(
                domain: "LocalHTTPServer",
                code: 1,
                userInfo: [NSLocalizedDescriptionKey: "本地端口未就绪"]
            )
        }

        self.listener = listener
        return assigned
    }

    func stop() {
        listener?.cancel()
        listener = nil
        port = 0
    }

    // MARK: - 连接处理

    private func handle(_ connection: NWConnection) {
        connection.start(queue: queue)
        readRequest(connection, buffer: Data())
    }

    /// 只关心请求头：读到空行为止，body 一概不看（页面只发 GET）。
    private func readRequest(_ connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 8192) { [weak self] chunk, _, isComplete, error in
            guard let self else {
                connection.cancel()
                return
            }
            if error != nil {
                connection.cancel()
                return
            }

            var data = buffer
            if let chunk, !chunk.isEmpty {
                data.append(chunk)
            }

            if let headerEnd = data.range(of: Data("\r\n\r\n".utf8)) {
                let head = String(decoding: data[..<headerEnd.lowerBound], as: UTF8.self)
                self.respond(to: head, on: connection)
                return
            }

            // 超过 64 KB 还没见到空行，直接掐掉，避免半开连接堆着。
            if isComplete || data.count > 64 * 1024 {
                connection.cancel()
                return
            }

            self.readRequest(connection, buffer: data)
        }
    }

    private func respond(to head: String, on connection: NWConnection) {
        let firstLine = head
            .split(separator: "\r\n", maxSplits: 1, omittingEmptySubsequences: true)
            .first
            .map(String.init) ?? ""
        let parts = firstLine.split(separator: " ")

        guard parts.count >= 2, parts[0] == "GET" else {
            send(status: "405 Method Not Allowed",
                 mimeType: "text/plain; charset=utf-8",
                 body: Data("method not allowed".utf8),
                 on: connection)
            return
        }

        let rawPath = String(parts[1])
        let path = rawPath
            .split(separator: "?", maxSplits: 1, omittingEmptySubsequences: true)
            .first
            .map(String.init) ?? "/"
        let relative = path == "/" ? "index.html" : String(path.dropFirst())

        let rootPath = root.standardizedFileURL.path
        let fileURL = root.appendingPathComponent(relative).standardizedFileURL
        // 目录穿越防护：解析后的路径必须仍在 www/ 之内。
        guard fileURL.path.hasPrefix(rootPath) else {
            send(status: "403 Forbidden",
                 mimeType: "text/plain; charset=utf-8",
                 body: Data("forbidden".utf8),
                 on: connection)
            return
        }

        guard let body = try? Data(contentsOf: fileURL) else {
            send(status: "404 Not Found",
                 mimeType: "text/plain; charset=utf-8",
                 body: Data("not found: \(relative)".utf8),
                 on: connection)
            return
        }

        send(status: "200 OK",
             mimeType: Self.mimeType(for: relative),
             body: body,
             on: connection)
    }

    private func send(status: String, mimeType: String, body: Data, on connection: NWConnection) {
        var header = "HTTP/1.1 \(status)\r\n"
        header += "Content-Type: \(mimeType)\r\n"
        header += "Content-Length: \(body.count)\r\n"
        header += "Cache-Control: no-store\r\n"
        header += "X-Content-Type-Options: nosniff\r\n"
        header += "Connection: close\r\n\r\n"

        var payload = Data(header.utf8)
        payload.append(body)

        connection.send(content: payload, completion: .contentProcessed { _ in
            connection.cancel()
        })
    }

    private static func mimeType(for name: String) -> String {
        let lower = name.lowercased()
        if lower.hasSuffix(".html") || lower.hasSuffix(".htm") { return "text/html; charset=utf-8" }
        if lower.hasSuffix(".css") { return "text/css; charset=utf-8" }
        if lower.hasSuffix(".js") || lower.hasSuffix(".mjs") { return "application/javascript; charset=utf-8" }
        if lower.hasSuffix(".json") { return "application/json; charset=utf-8" }
        if lower.hasSuffix(".png") { return "image/png" }
        if lower.hasSuffix(".jpg") || lower.hasSuffix(".jpeg") { return "image/jpeg" }
        if lower.hasSuffix(".svg") { return "image/svg+xml" }
        if lower.hasSuffix(".webp") { return "image/webp" }
        if lower.hasSuffix(".woff2") { return "font/woff2" }
        if lower.hasSuffix(".ttf") { return "font/ttf" }
        return "application/octet-stream"
    }
}
