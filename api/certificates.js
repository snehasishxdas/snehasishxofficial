const { requireAdmin } = require("../lib/auth");
const { getDatabase, queryWithRetry } = require("../lib/content");
const { isSameOrigin, readJson, sendJson } = require("../lib/http");

const maxFileBytes = 3 * 1024 * 1024;
const allowedMimeTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

function fileMimeType(bytes) {
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return "";
}

function parseUpload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Upload details are required." };
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
  const data = typeof body.data === "string" ? body.data : "";
  if (!title || title.length > 200) return { error: "Certificate title is required and must be 200 characters or fewer." };
  if (!fileName || fileName.length > 255 || /[\\/\0]/.test(fileName)) return { error: "Choose a valid file name." };
  const match = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
  if (!match) return { error: "Upload a PDF, JPEG, PNG, or WebP file." };
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > maxFileBytes) return { error: "Certificate files must be no larger than 3 MB." };
  const detectedMimeType = fileMimeType(buffer);
  if (!detectedMimeType || detectedMimeType !== match[1] || !allowedMimeTypes.has(detectedMimeType)) {
    return { error: "The file contents do not match a supported PDF or image format." };
  }
  return { title, fileName, mimeType: detectedMimeType, base64: buffer.toString("base64") };
}

module.exports = async function handler(request, response) {
  try {
    if (request.method === "GET") {
      const sql = getDatabase();
      const rows = await queryWithRetry(() => sql`
        SELECT id, title, file_name, mime_type, created_at
        FROM portfolio_certificates
        ORDER BY created_at DESC
      `);
      sendJson(response, 200, { certificates: rows });
      return;
    }
    if (!["POST", "DELETE"].includes(request.method)) {
      response.setHeader("Allow", "GET, POST, DELETE");
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }
    if (!isSameOrigin(request)) {
      sendJson(response, 403, { error: "Request origin is not allowed." });
      return;
    }
    if (!requireAdmin(request, response)) return;

    const sql = getDatabase();
    if (request.method === "POST") {
      const body = await readJson(request, 5 * 1024 * 1024);
      const upload = parseUpload(body);
      if (upload.error) {
        sendJson(response, 400, { error: upload.error });
        return;
      }
      const duplicates = await queryWithRetry(() => sql`
        SELECT id FROM portfolio_certificates
        WHERE lower(btrim(title)) = lower(btrim(${upload.title}))
        LIMIT 1
      `);
      if (duplicates.length) {
        sendJson(response, 409, { error: "A certificate with this title already exists." });
        return;
      }
      const rows = await queryWithRetry(() => sql`
        INSERT INTO portfolio_certificates (title, file_name, mime_type, file_data)
        VALUES (${upload.title}, ${upload.fileName}, ${upload.mimeType}, decode(${upload.base64}, 'base64'))
        RETURNING id, title, file_name, mime_type, created_at
      `);
      sendJson(response, 201, { ok: true, certificate: rows[0] });
      return;
    }

    const id = new URL(request.url, `http://${request.headers.host || "localhost"}`).searchParams.get("id") || "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      sendJson(response, 400, { error: "A valid certificate ID is required." });
      return;
    }
    const rows = await queryWithRetry(() => sql`
      DELETE FROM portfolio_certificates WHERE id = ${id}::uuid RETURNING id
    `);
    if (!rows.length) {
      sendJson(response, 404, { error: "Certificate not found." });
      return;
    }
    sendJson(response, 200, { ok: true });
  } catch (error) {
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    if (error.code === "23505") {
      sendJson(response, 409, { error: "A certificate with this title already exists." });
      return;
    }
    console.error("Could not process portfolio certificates:", error);
    sendJson(response, 500, { error: "Could not process portfolio certificates." });
  }
};

module.exports.parseUpload = parseUpload;
