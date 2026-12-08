const { neon } = require("@neondatabase/serverless");

const requiredSectionNames = ["about", "projects", "skills", "experience", "certifications", "leadership", "objective"];
const optionalSectionNames = ["metrics"];
const sectionNames = [...requiredSectionNames, ...optionalSectionNames];
const orderedSectionIds = new Set(["home", "about", "experience", "skills", "statement", "projects", "certifications", "competitions", "activities", "metrics"]);
const allowedContentKeys = new Set([...sectionNames, "customSections", "sectionOrder"]);
let database;

function normalizeText(value) {
  return String(value == null ? "" : value).trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function canonicalValue(value) {
  if (typeof value === "string") return normalizeText(value);
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (!value || typeof value !== "object") return value;
  return Object.keys(value)
    .filter(key => key !== "id")
    .sort()
    .reduce((result, key) => {
      result[key] = canonicalValue(value[key]);
      return result;
    }, {});
}

function duplicateEntry(items) {
  const seen = new Set();
  for (const item of items) {
    const identityField = ["title", "text", "category", "label"].find(key =>
      typeof item[key] === "string" && normalizeText(item[key])
    );
    const fingerprint = identityField
      ? `${identityField}:${normalizeText(item[identityField])}`
      : JSON.stringify(canonicalValue(item));
    if (fingerprint === "{}" || fingerprint === "[]" || fingerprint === '""') continue;
    if (seen.has(fingerprint)) return true;
    seen.add(fingerprint);
  }
  return false;
}

function hasDuplicateListValues(value) {
  if (!Array.isArray(value) || value.some(entry => typeof entry !== "string")) return false;
  const normalized = value.map(normalizeText).filter(Boolean);
  return new Set(normalized).size !== normalized.length;
}

function validateItem(item, section) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return `Every ${section} entry must be an object.`;
  }
  for (const [key, field] of Object.entries(item)) {
    if (typeof field === "string" && field.length > 20000) return `A field in ${section} is too long.`;
    if (key === "link" && typeof field !== "string") return `A link in ${section} must be a URL string.`;
    if (key === "link" && field) {
      let link;
      try {
        link = new URL(field);
      } catch {
        return `A link in ${section} must be a complete URL.`;
      }
      if (!["http:", "https:", "mailto:", "tel:"].includes(link.protocol)) return `A link in ${section} uses an unsupported URL type.`;
    }
    if (Array.isArray(field)) {
      if (field.length > 200 || field.some(entry => typeof entry !== "string" || entry.length > 2000)) {
        return `A list in ${section} is invalid or too long.`;
      }
      if (hasDuplicateListValues(field)) return `The ${section} entry contains duplicate ${key}.`;
    } else if (typeof field !== "string") {
      return `A field in ${section} has an unsupported value.`;
    }
  }
  return null;
}

function validateContent(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "Content must be an object.";
  }

  const keys = Object.keys(value);
  if (keys.some(key => !allowedContentKeys.has(key))
    || requiredSectionNames.some(key => !Array.isArray(value[key]))
    || optionalSectionNames.some(key => value[key] !== undefined && !Array.isArray(value[key]))) {
    return "Content must include an array for each supported section.";
  }

  if (value.sectionOrder !== undefined) {
    if (!Array.isArray(value.sectionOrder) || value.sectionOrder.length > 100) {
      return "Section order must be a list of no more than 100 section IDs.";
    }
    const seenSectionIds = new Set();
    for (const id of value.sectionOrder) {
      if (typeof id !== "string" || (!orderedSectionIds.has(id) && !/^custom:[a-zA-Z0-9_-]{1,80}$/.test(id))) {
        return "Section order contains an invalid section ID.";
      }
      if (seenSectionIds.has(id)) return "Section order cannot contain duplicate sections.";
      seenSectionIds.add(id);
    }
  }

  for (const section of sectionNames) {
    const items = value[section] || [];
    if (items.length > 100) return `The ${section} section has too many entries.`;
    for (const item of items) {
      const error = validateItem(item, section);
      if (error) return error;
      if (section === "metrics" && (
        typeof item.value !== "string" || !/^\d{1,8}(?:\.\d{1,2})?$/.test(item.value)
        || typeof item.label !== "string" || !item.label.trim()
        || typeof item.suffix !== "string" || item.suffix.length > 12
      )) return "Every metrics entry needs a valid number, suffix, and description.";
    }
    if (duplicateEntry(items)) return `The ${section} section contains duplicate entries.`;
  }

  const customSections = value.customSections === undefined ? [] : value.customSections;
  if (!Array.isArray(customSections) || customSections.length > 30) {
    return "Custom sections must be an array with no more than 30 sections.";
  }
  const sectionIds = new Set();
  const sectionTitles = new Set();
  for (const section of customSections) {
    if (!section || typeof section !== "object" || Array.isArray(section)) return "Every custom section must be an object.";
    if (typeof section.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(section.id)) return "Every custom section needs a valid ID.";
    if (typeof section.title !== "string" || !section.title.trim() || section.title.length > 120) return "Every custom section needs a title of 120 characters or fewer.";
    if (typeof section.description !== "string" || section.description.length > 2000) return "A custom section description is too long.";
    if (!Array.isArray(section.entries) || section.entries.length > 100) return "A custom section must have an entry list with no more than 100 entries.";
    const normalizedTitle = normalizeText(section.title);
    if (sectionIds.has(section.id)) return "Custom section IDs must be unique.";
    if (sectionTitles.has(normalizedTitle)) return "Custom section titles must be unique.";
    sectionIds.add(section.id);
    sectionTitles.add(normalizedTitle);
    const entryIds = new Set();
    for (const entry of section.entries) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return `Every entry in ${section.title} must be an object.`;
      if (typeof entry.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(entry.id)) return `Every entry in ${section.title} needs a valid ID.`;
      if (entryIds.has(entry.id)) return `Entry IDs in ${section.title} must be unique.`;
      entryIds.add(entry.id);
      if (typeof entry.title !== "string" || entry.title.length > 200) return `An entry title in ${section.title} is too long.`;
      if (typeof entry.description !== "string" || entry.description.length > 5000) return `An entry description in ${section.title} is too long.`;
      if (typeof entry.link !== "string" || entry.link.length > 2000) return `An entry link in ${section.title} is invalid.`;
      if (entry.link) {
        let link;
        try {
          link = new URL(entry.link);
        } catch {
          return `An entry link in ${section.title} must be a complete URL.`;
        }
        if (!["http:", "https:", "mailto:", "tel:"].includes(link.protocol)) return `An entry link in ${section.title} uses an unsupported URL type.`;
      }
      if (!Array.isArray(entry.fields) || entry.fields.length > 50) return `An entry in ${section.title} has an invalid detail list.`;
      const labels = new Set();
      for (const field of entry.fields) {
        if (!field || typeof field !== "object" || Array.isArray(field)
          || typeof field.label !== "string" || !field.label.trim() || field.label.length > 80
          || typeof field.value !== "string" || field.value.length > 2000) {
          return `An entry detail in ${section.title} is invalid.`;
        }
        const label = normalizeText(field.label);
        if (labels.has(label)) return `Detail labels in ${section.title} must be unique within an entry.`;
        labels.add(label);
      }
    }
    if (duplicateEntry(section.entries)) return `The ${section.title} section contains duplicate entries.`;
  }

  const groupedSections = new Map(customSections.map(section => [section.id, section]));
  const activities = groupedSections.get("activities");
  if (activities) {
    const leadershipTitles = new Set(value.leadership.map(item => normalizeText(item.title || item.category || item.description)).filter(Boolean));
    if (activities.entries.some(entry => {
      const title = normalizeText(entry.title || entry.description);
      return title && leadershipTitles.has(title);
    })) return "The Extracurricular Activities section contains duplicate entries.";
  }

  const credentialEntries = groupedSections.get("key-certifications");
  if (credentialEntries) {
    const credentialNames = new Set(value.certifications.flatMap(item => [item.category, ...(item.items || [])]).map(normalizeText).filter(Boolean));
    if (credentialEntries.entries.some(entry => {
      const title = normalizeText(entry.title || entry.description);
      return title && credentialNames.has(title);
    })) return "The Certificates & Credentials section contains duplicate entries.";
  }
  return null;
}

function getDatabase() {
  const connectionString = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Neon is not configured. Set DATABASE_URL_POOLED or DATABASE_URL.");
  }
  if (!database) database = neon(connectionString);
  return database;
}

function isTransientDatabaseError(error) {
  const details = [];
  let current = error;
  for (let depth = 0; current && depth < 4; depth++, current = current.cause) {
    details.push(current.message || "", current.code || "");
    const status = current.status || current.statusCode;
    if (status === 429 || status >= 500) return true;
    if (typeof current.code === "string" && (
      current.code.startsWith("08") ||
      ["40001", "40P01", "53300", "57P01", "57P02", "57P03"].includes(current.code)
    )) return true;
  }
  return /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|EHOSTUNREACH|ECONNREFUSED/i.test(details.join(" "));
}

async function queryWithRetry(query) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await query();
    } catch (error) {
      if (attempt >= 2 || !isTransientDatabaseError(error)) throw error;
      await new Promise(resolve => setTimeout(resolve, 300 * (2 ** attempt) + Math.random() * 150));
    }
  }
}

async function readDatabaseContent(sql) {
  const rows = await queryWithRetry(() => sql`SELECT content FROM portfolio_content WHERE id = 'published'`);
  if (!rows.length) throw new Error("Published portfolio content was not found in Neon.");
  const content = typeof rows[0].content === "string" ? JSON.parse(rows[0].content) : rows[0].content;
  const error = validateContent(content);
  if (error) throw new Error(`Saved portfolio content is invalid: ${error}`);
  return content;
}

async function readContent() {
  return readDatabaseContent(getDatabase());
}

async function writeContent(content) {
  const validationError = validateContent(content);
  if (validationError) throw new Error(validationError);

  const sql = getDatabase();
  await queryWithRetry(() => sql`
    INSERT INTO portfolio_content (id, content, updated_at)
    VALUES ('published', ${JSON.stringify(content)}::jsonb, now())
    ON CONFLICT (id)
    DO UPDATE SET content = EXCLUDED.content, updated_at = now()
  `);
}

module.exports = { getDatabase, queryWithRetry, readContent, validateContent, writeContent };
