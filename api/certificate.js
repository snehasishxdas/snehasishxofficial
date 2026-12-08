const { getDatabase, queryWithRetry } = require("../lib/content");

module.exports = async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.writeHead(405, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    response.end("Method not allowed.");
    return;
  }

  try {
    const id = new URL(request.url, `http://${request.headers.host || "localhost"}`).searchParams.get("id") || "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      response.end("A valid certificate ID is required.");
      return;
    }
    const sql = getDatabase();
    const rows = await queryWithRetry(() => sql`
      SELECT file_name, mime_type, encode(file_data, 'base64') AS data
      FROM portfolio_certificates
      WHERE id = ${id}::uuid
    `);
    if (!rows.length) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      response.end("Certificate not found.");
      return;
    }
    const fileName = rows[0].file_name.replace(/["\\\r\n]/g, "_");
    const fileContents = Buffer.from(rows[0].data, "base64");
    response.writeHead(200, {
      "Content-Type": rows[0].mime_type,
      "Content-Disposition": `inline; filename="${fileName}"`,
      "Content-Length": fileContents.length,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(fileContents);
  } catch (error) {
    console.error("Could not read portfolio certificate:", error);
    response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    response.end("Could not load certificate.");
  }
};
