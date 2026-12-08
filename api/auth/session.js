const { hasValidSession } = require("../../lib/auth");
const { sendJson } = require("../../lib/http");

module.exports = function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }

  try {
    sendJson(response, 200, { authenticated: hasValidSession(request) });
  } catch (error) {
    console.error("Could not check admin session:", error);
    const configured = error.message && error.message.startsWith("Admin authentication is not configured.");
    sendJson(response, configured ? 503 : 500, {
      error: configured ? error.message : "Could not check admin session."
    });
  }
};
