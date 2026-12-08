const dns = require("node:dns");
const https = require("node:https");

const resolver = new dns.promises.Resolver();
resolver.setServers(["1.1.1.1", "8.8.8.8"]);

function isDnsResolutionError(error) {
  for (let current = error, depth = 0; current && depth < 4; current = current.cause, depth++) {
    if (["ENOTFOUND", "EAI_AGAIN", "ESERVFAIL", "ENODATA", "EAI_FAIL"].includes(current.code)) {
      return true;
    }
    if (/getaddrinfo\s+(?:ENOTFOUND|EAI_AGAIN|ESERVFAIL|ENODATA|EAI_FAIL)/i.test(current.message || "")) {
      return true;
    }
  }
  return false;
}

function lookupWithPublicDns(hostname, options, callback) {
  const family = (typeof options === "number" ? options : options && options.family) || 4;
  const resolve = family === 6 ? resolver.resolve6.bind(resolver) : resolver.resolve4.bind(resolver);
  resolve(hostname).then(addresses => {
    const records = addresses.map(address => ({ address, family }));
    if (options && typeof options === "object" && options.all) {
      callback(null, records);
      return;
    }
    callback(null, records[0].address, family);
  }, callback);
}

async function fetchWithPublicDns(request) {
  const url = new URL(request.url);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".neon.tech")) {
    throw new Error("The DNS fallback only supports HTTPS Neon endpoints.");
  }

  const body = Buffer.from(await request.arrayBuffer());
  const headers = Object.fromEntries(request.headers.entries());
  if (body.length && !headers["content-length"]) headers["content-length"] = String(body.length);

  return new Promise((resolve, reject) => {
    const responseRequest = https.request({
      hostname: url.hostname,
      port: url.port || 443,
      path: `${url.pathname}${url.search}`,
      method: request.method,
      headers,
      lookup: lookupWithPublicDns,
      timeout: 15000
    }, response => {
      const chunks = [];
      response.on("data", chunk => chunks.push(chunk));
      response.on("end", () => {
        const status = response.statusCode || 500;
        const responseHeaders = new Headers();
        for (const [name, value] of Object.entries(response.headers)) {
          if (value !== undefined) responseHeaders.set(name, Array.isArray(value) ? value.join(", ") : value);
        }
        const responseBody = [204, 205, 304].includes(status) ? null : Buffer.concat(chunks);
        resolve(new Response(responseBody, {
          status,
          statusText: response.statusMessage,
          headers: responseHeaders
        }));
      });
    });

    responseRequest.setTimeout(15000, () => responseRequest.destroy(new Error("Neon request timed out.")));
    responseRequest.on("error", reject);
    if (request.signal) {
      const abort = () => responseRequest.destroy(request.signal.reason || new Error("Neon request was aborted."));
      if (request.signal.aborted) abort();
      else request.signal.addEventListener("abort", abort, { once: true });
    }
    responseRequest.end(body.length ? body : undefined);
  });
}

async function localNeonFetch(input, init) {
  const request = new Request(input, init);
  const fallbackRequest = request.clone();
  try {
    return await fetch(request);
  } catch (error) {
    const hostname = new URL(request.url).hostname;
    if (!hostname.endsWith(".neon.tech") || !isDnsResolutionError(error)) throw error;
    return fetchWithPublicDns(fallbackRequest);
  }
}

module.exports = localNeonFetch;
