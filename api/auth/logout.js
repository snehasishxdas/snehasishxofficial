const { logout } = require("../../lib/auth");
const { isSameOrigin, sendJson } = require("../../lib/http");

module.exports = function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }
  if (!isSameOrigin(request)) {
    sendJson(response, 403, { error: "Request origin is not allowed." });
    return;
  }
  logout(request, response);
};
