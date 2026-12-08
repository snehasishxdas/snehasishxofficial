const { login } = require("../../lib/auth");
const { isSameOrigin, readJson, sendJson } = require("../../lib/http");

module.exports = async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }
  if (!isSameOrigin(request)) {
    sendJson(response, 403, { error: "Request origin is not allowed." });
    return;
  }

  try {
    const body = await readJson(request, 2048);
    login(request, response, body && body.password);
  } catch (error) {
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    if (error.message && error.message.startsWith("Admin authentication is not configured.")) {
      sendJson(response, 503, { error: error.message });
      return;
    }
    console.error("Could not sign in to portfolio editor:", error);
    sendJson(response, 500, { error: "Could not sign in." });
  }
};
