const http = require("http");
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env.local"), quiet: true });
if (!process.env.VERCEL) {
  const { neonConfig } = require("@neondatabase/serverless");
  neonConfig.fetchFunction = require("./lib/local-neon-fetch");
}

const apiRoutes = {
  "/api/content": require("./api/content"),
  "/api/site-content": require("./api/site-content"),
  "/api/messages": require("./api/messages"),
  "/api/certificates": require("./api/certificates"),
  "/api/certificate": require("./api/certificate"),
  "/api/auth/session": require("./api/auth/session"),
  "/api/auth/login": require("./api/auth/login"),
  "/api/auth/logout": require("./api/auth/logout")
};

const host = "127.0.0.1";
const port = Number(process.env.PORT) || 3000;
const root = __dirname;
const indexFile = "Snehasish Das — ML & AI Engineer.html";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8"
};

const server = http.createServer((request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, `http://${host}`).pathname);
  } catch {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }

  if (apiRoutes[pathname]) {
    apiRoutes[pathname](request, response);
    return;
  }
  if (pathname.startsWith("/api/")) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    response.writeHead(405);
    response.end("Method not allowed");
    return;
  }

  if (pathname === "/" || pathname === "/contact") pathname = `/${indexFile}`;

  const requestedPath = path.resolve(root, `.${pathname}`);
  if (requestedPath !== root && !requestedPath.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }
  const relativePath = path.relative(root, requestedPath);
  if (relativePath.split(path.sep).some(part => part === "node_modules" || part === ".vercel" || /^\.env(?:\.|$)/i.test(part))) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  fs.stat(requestedPath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(requestedPath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    fs.createReadStream(requestedPath).pipe(response);
  });
});

server.listen(port, host, () => {
  console.log(`Portfolio running at http://localhost:${port}`);
});
