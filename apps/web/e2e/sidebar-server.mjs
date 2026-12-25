// Isolated Web-only check. Keep the real API and the developer's running stack out of this run.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import next from "next";

const hostname = "127.0.0.1";
const snapshot = JSON.stringify({
  hasData: false,
  revision: 0,
  busy: false,
  at: "2026-10-11T09:00",
  rows: [],
  assets: [],
  intents: [],
  sources: [],
  dates: [],
  moments: [],
});
process.env.BUSINESS_URL = "http://127.0.0.1:1";
const server = createServer();
server.listen(0, hostname);
await once(server, "listening");
const { port } = server.address();
// Exercise production hydration. A dev server can issue duplicate initial reads in Strict Mode.
const app = next({ dev: false, hostname, port });
try {
  await app.prepare();
  const handle = app.getRequestHandler();
  server.on("request", (request, response) => {
    const path = request.url.split("?")[0];
    if (path === "/api/workbench" && request.method === "GET") {
      response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(snapshot);
    } else if (path.startsWith("/api/")) {
      response.writeHead(404);
      response.end();
    } else {
      handle(request, response);
    }
  });
  const url = `http://${hostname}:${port}`;
  const tests = spawn("pnpm", ["exec", "playwright", "test", "e2e/sidebar.spec.ts"], {
    stdio: "inherit",
    env: { ...process.env, WEB_URL: url },
  });
  const [code] = await once(tests, "exit");
  process.exitCode = code ?? 1;
} finally {
  server.close();
  server.closeAllConnections();
  await app.close();
}
// The framework may leave background handles open after our one-shot server closes.
process.exit(process.exitCode ?? 1);
