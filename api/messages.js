const { requireAdmin } = require("../lib/auth");
const { getDatabase, queryWithRetry } = require("../lib/content");
const { isSameOrigin, readJson, sendJson } = require("../lib/http");

const allowedTypes = new Set(["contact", "connect", "idea"]);

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function validateMessage(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "Message must be an object.";
  if (!allowedTypes.has(value.type)) return "Choose a valid request type.";
  const limits = { name: 120, email: 254, phone: 40, subject: 200, message: 10000 };
  for (const [field, maxLength] of Object.entries(limits)) {
    const text = cleanText(value[field]);
    if (!text || text.length > maxLength) return `${field[0].toUpperCase()}${field.slice(1)} is required and must be ${maxLength} characters or fewer.`;
  }
  const email = cleanText(value.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a valid email address.";
  if (!/[0-9]/.test(cleanText(value.phone))) return "Enter a valid phone number.";
  return null;
}

module.exports = async function handler(request, response) {
  try {
    if (request.method === "GET") {
      if (!requireAdmin(request, response)) return;
      const sql = getDatabase();
      const rows = await queryWithRetry(() => sql`
        SELECT id, type, name, email, phone, subject, message, status, created_at, replied_at
        FROM portfolio_messages
        ORDER BY created_at DESC
        LIMIT 500
      `);
      sendJson(response, 200, { messages: rows });
      return;
    }

    if (!["POST", "PATCH"].includes(request.method)) {
      response.setHeader("Allow", "GET, POST, PATCH");
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }
    if (!isSameOrigin(request)) {
      sendJson(response, 403, { error: "Request origin is not allowed." });
      return;
    }

    const body = await readJson(request, 16384);
    if (request.method === "POST") {
      const validationError = validateMessage(body);
      if (validationError) {
        sendJson(response, 400, { error: validationError });
        return;
      }
      const sql = getDatabase();
      const rows = await queryWithRetry(() => sql`
        INSERT INTO portfolio_messages (type, name, email, phone, subject, message)
        VALUES (
          ${body.type},
          ${cleanText(body.name)},
          ${cleanText(body.email)},
          ${cleanText(body.phone)},
          ${cleanText(body.subject)},
          ${cleanText(body.message)}
        )
        RETURNING id
      `);
      sendJson(response, 201, { ok: true, id: rows[0].id });
      return;
    }

    if (!requireAdmin(request, response)) return;
    if (body.status !== "replied" || typeof body.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.id)) {
      sendJson(response, 400, { error: "A valid message ID and replied status are required." });
      return;
    }
    const sql = getDatabase();
    const rows = await queryWithRetry(() => sql`
      UPDATE portfolio_messages
      SET status = 'replied', replied_at = now()
      WHERE id = ${body.id}::uuid AND status = 'pending'
      RETURNING id, status, replied_at
    `);
    if (!rows.length) {
      sendJson(response, 409, { error: "This message is already replied to or no longer exists; its status cannot be changed." });
      return;
    }
    sendJson(response, 200, { ok: true, message: rows[0] });
  } catch (error) {
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    console.error("Could not process portfolio messages:", error);
    sendJson(response, 500, { error: "Could not process portfolio messages." });
  }
};

module.exports.validateMessage = validateMessage;
