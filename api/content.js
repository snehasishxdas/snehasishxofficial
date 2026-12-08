const { requireAdmin } = require("../lib/auth");
const { isSameOrigin, readJson, sendJson } = require("../lib/http");
const { readContent, validateContent, writeContent } = require("../lib/content");

module.exports = async function handler(request, response) {
  try {
    if (!["GET", "PUT"].includes(request.method)) {
      response.setHeader("Allow", "GET, PUT");
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }
    if (!requireAdmin(request, response)) return;

    if (request.method === "GET") {
      sendJson(response, 200, await readContent());
      return;
    }
    if (!isSameOrigin(request)) {
      sendJson(response, 403, { error: "Request origin is not allowed." });
      return;
    }

    const content = await readJson(request);
    const validationError = validateContent(content);
    if (validationError) {
      sendJson(response, 400, { error: validationError });
      return;
    }

    await writeContent(content);
    sendJson(response, 200, { ok: true });
  } catch (error) {
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    console.error("Could not process portfolio content:", error);
    sendJson(response, 500, { error: "Could not process portfolio content." });
  }
};
