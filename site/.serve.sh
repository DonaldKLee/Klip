#!/bin/zsh
cd "$(dirname "$0")/out" || exit 1
exec python3 -c 'import http.server,socketserver; socketserver.TCPServer(("127.0.0.1",5319), http.server.SimpleHTTPRequestHandler).serve_forever()'
