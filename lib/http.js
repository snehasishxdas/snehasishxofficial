function sendJson(response, status, value, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers
  });
  response.end(JSON.stringify(value));
}

function readJson(request, maxBytes = 1024 * 1024) {
  if (request.body !== undefined) {
    try {
      const body = request.body;
      const encoded = Buffer.isBuffer(body)
        ? body
        : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
      if (encoded.length > maxBytes) {
        return Promise.reject(Object.assign(new Error("Request body is too large."), { statusCode: 413 }));
      }
      return Promise.resolve(Buffer.isBuffer(body) || typeof body === "string"
        ? JSON.parse(encoded.toString("utf8"))
        : body);
    } catch (error) {
      if (error.statusCode) return Promise.reject(error);
      return Promise.reject(Object.assign(new Error("Request body must be valid JSON."), { statusCode: 400 }));
    }
  }

  return new Promise((resolve, reject) => {
    const length = Number(request.headers["content-length"]);
    if (Number.isFinite(length) && length > maxBytes) {
      request.resume();
      reject(Object.assign(new Error("Request body is too large."), { statusCode: 413 }));
      return;
    }

    let bytes = 0;
    const chunks = [];
    request.on("data", chunk => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        chunks.length = 0;
        reject(Object.assign(new Error("Request body is too large."), { statusCode: 413 }));
        request.resume();
        return;
      }
      chunks.push(chunk);
    });
    request.on("error", reject);
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("Request body must be valid JSON."), { statusCode: 400 }));
      }
    });
  });
}

function isSameOrigin(request) {
  const origin = request.headers.origin;
  const firstHeader = value => {
    const header = Array.isArray(value) ? value[0] : value;
    return typeof header === "string" ? header.split(",")[0].trim() : "";
  };
  const hosts = [
    firstHeader(request.headers["x-forwarded-host"]),
    firstHeader(request.headers.host)
  ].filter(Boolean);
  const protocol = firstHeader(request.headers["x-forwarded-proto"])
    || (request.socket.encrypted ? "https" : "http");
  if (!origin || !hosts.length || !["http", "https"].includes(protocol)) return false;

  try {
    if (request.headers["sec-fetch-site"] === "cross-site") return false;
    const originUrl = new URL(origin);
    return originUrl.protocol === `${protocol}:`
      && hosts.some(host => {
        try {
          return new URL(`${protocol}://${host}`).host === originUrl.host;
        } catch {
          return false;
        }
      });
  } catch {
    return false;
  }
}

module.exports = { isSameOrigin, readJson, sendJson };
