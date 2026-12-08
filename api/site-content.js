const { readContent } = require("../lib/content");
const { sendJson } = require("../lib/http");

module.exports = async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }

  try {
    sendJson(response, 200, await readContent());
  } catch (error) {
    console.error("Could not read live portfolio content:", error);
    sendJson(response, 500, { error: "Could not load live portfolio content." });
  }
};
