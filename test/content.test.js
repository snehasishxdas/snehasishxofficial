const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { validateContent } = require("../lib/content");
const { isSameOrigin, readJson } = require("../lib/http");
const { validateMessage } = require("../api/messages");
const { parseUpload } = require("../api/certificates");

function content() {
  return {
    about: [],
    projects: [],
    skills: [],
    experience: [],
    certifications: [],
    leadership: [],
    objective: [],
    customSections: []
  };
}

test("accepts unique custom sections with unique nested details", () => {
  const value = content();
  value.customSections.push({
    id: "activities",
    title: "Activities",
    description: "",
    entries: [
      { id: "volunteer", title: "Festival volunteer", description: "Helped with outreach.", link: "", fields: [{ label: "Date", value: "2026" }] },
      { id: "member", title: "Community member", description: "Active participant.", link: "", fields: [] }
    ]
  });
  assert.equal(validateContent(value), null);
});

test("keeps older fixed-section content compatible but rejects invalid custom section data", () => {
  const legacy = content();
  delete legacy.customSections;
  assert.equal(validateContent(legacy), null);
  assert.match(validateContent({ ...content(), customSections: null }), /custom sections must be an array/i);
});

test("validates unique, supported public section ordering", () => {
  const value = content();
  value.sectionOrder = ["home", "about", "experience", "custom:research"];
  assert.equal(validateContent(value), null);
  assert.match(validateContent({ ...value, sectionOrder: ["home", "home"] }), /duplicate sections/i);
  assert.match(validateContent({ ...value, sectionOrder: ["contact"] }), /invalid section ID/i);
});

test("validates editable statistics while keeping legacy content compatible", () => {
  const value = content();
  assert.equal(validateContent(value), null);
  value.metrics = [
    { value: "12", suffix: "+", label: "Projects delivered" },
    { value: "8.0", suffix: "", label: "CGPA" }
  ];
  assert.equal(validateContent(value), null);
  assert.match(validateContent({ ...value, metrics: [...value.metrics, { value: "10", suffix: "", label: " cgpa " }] }), /metrics section contains duplicate entries/i);
  assert.match(validateContent({ ...value, metrics: [{ value: 12, suffix: "", label: "Projects" }] }), /field in metrics/i);
});

test("rejects malformed optional links for public cards", () => {
  const value = content();
  value.projects.push({ title: "Project", category: "AI", description: "A project.", tags: [], link: "javascript:alert(1)" });
  assert.match(validateContent(value), /unsupported URL type/i);
});

test("rejects duplicate entries across merged public sections", () => {
  const value = content();
  value.leadership.push({ title: "Festival Coordinator", category: "Leadership", description: "Managed outreach." });
  value.customSections.push({
    id: "activities",
    title: "Community activities",
    description: "",
    entries: [{ id: "coordinator", title: "festival coordinator", description: "A duplicate role.", link: "", fields: [] }]
  });
  assert.match(validateContent(value), /Extracurricular Activities section contains duplicate entries/i);

  const credentials = content();
  credentials.certifications.push({ category: "Cybersecurity", items: ["Google Cybersecurity Professional"] });
  credentials.customSections.push({
    id: "key-certifications",
    title: "Key certifications",
    description: "",
    entries: [{ id: "google-cyber", title: " google cybersecurity professional ", description: "", link: "", fields: [] }]
  });
  assert.match(validateContent(credentials), /Certificates & Credentials section contains duplicate entries/i);
});

test("rejects duplicate entries regardless of case, whitespace, or IDs", () => {
  const value = content();
  value.projects.push(
    { title: "AI Project", description: "Builds useful tools." },
    { title: " ai   project ", description: "A different description." }
  );
  assert.match(validateContent(value), /projects section contains duplicate entries/i);
});

test("rejects duplicate list values and custom entry details", () => {
  const listValue = content();
  listValue.skills.push({ category: "Languages", items: ["Python", " python "] });
  assert.match(validateContent(listValue), /duplicate items/i);

  const customValue = content();
  customValue.customSections.push({
    id: "links",
    title: "Links",
    description: "",
    entries: [
      { id: "one", title: "GitHub", description: "Profile", link: "", fields: [] },
      { id: "two", title: " github ", description: "Another profile URL", link: "", fields: [] }
    ]
  });
  assert.match(validateContent(customValue), /Links section contains duplicate entries/i);
});

test("validates all required public inquiry fields and request types", () => {
  const request = {
    type: "contact",
    name: "Sneha",
    email: "hello@example.com",
    phone: "+91 9876543210",
    subject: "Collaboration",
    message: "I would like to discuss a project."
  };
  assert.equal(validateMessage(request), null);
  assert.match(validateMessage({ ...request, type: "unknown" }), /request type/i);
  assert.match(validateMessage({ ...request, phone: "" }), /phone is required/i);
});

test("supports Vercel's pre-parsed JSON request bodies and forwarded origin headers", async () => {
  const body = { password: "not-logged" };
  assert.deepEqual(await readJson({ body }), body);
  assert.equal(isSameOrigin({
    headers: {
      origin: "https://portfolio.vercel.app",
      "x-forwarded-host": "portfolio.vercel.app",
      "x-forwarded-proto": "https",
      "sec-fetch-site": "same-origin"
    },
    socket: {}
  }), true);
});

test("accepts only supported certificate file signatures", () => {
  const pdf = Buffer.from("%PDF-1.7\nportfolio");
  const valid = parseUpload({
    title: "Course certificate",
    fileName: "certificate.pdf",
    data: `data:application/pdf;base64,${pdf.toString("base64")}`
  });
  assert.equal(valid.error, undefined);
  assert.equal(valid.mimeType, "application/pdf");

  const invalid = parseUpload({
    title: "Spoofed file",
    fileName: "certificate.pdf",
    data: `data:application/pdf;base64,${Buffer.from("not a PDF").toString("base64")}`
  });
  assert.match(invalid.error, /contents do not match/i);
});

test("keeps the embedded app valid, portraits visible, and sections reorderable", () => {
  const html = readFileSync(path.join(__dirname, "..", "Snehasish Das — ML & AI Engineer.html"), "utf8");
  const script = html.match(/<script\b[^>]*type="module"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  assert.ok(script, "the page should contain its application module");
  assert.doesNotThrow(() => new Function(`return (async () => {${script}\n})`));
  assert.match(html, /id="base"[^>]+src="\/image\.png"/);
  assert.match(html, /id="pic"[^>]+src="\/image\.png"/);
  assert.doesNotMatch(html, /\.pic\s*,\s*\.device-photo\s*\{\s*display\s*:\s*none\s*!important/);
  assert.match(html, /source media="\(\max-width: 600px\)" srcset="\/animation_mobile\.png"/);
  assert.match(html, /source media="\(\max-width: 1024px\)" srcset="\/animation_tablet\.png"/);
  assert.match(html, /img src="\/animation_desktop\.png" alt="" fetchpriority="high"/);
  assert.match(html, /animation:loader-art-left 3s/);
  assert.match(html, /animation:loader-art-right 3s/);
  assert.match(html, /function cardArrow\(/);
  assert.match(html, /metrics:\{label:'Statistics'/);
  assert.match(html, /#about>\.about-intro/);
  assert.doesNotMatch(html, /<section id="contact"/);
  assert.match(html, /id="adminOrderSection"/);
  assert.match(html, /data-order-id="experience"/);
  assert.match(html, /data-order-id="activities"/);
  assert.match(html, /function requestNewName\(label,maxLength\)/);
  assert.match(html, /const title=requestNewName\('section',120\)/);
  assert.match(html, /if\(nameField\)item\[nameField\]=name/);
  assert.match(html, /function initMouseEffect\(\)/);
  assert.match(html, /prefers-reduced-motion: reduce/);
  assert.match(html, /const offsetX=\(x\/width-\.5\)\*32,offsetY=\(y\/height-\.5\)\*22/);
  assert.match(html, /function prepareCardReveals\(\)/);
  assert.match(html, /classList\.add\('rv','reveal-x'\)/);
  assert.match(html, /@media\(min-width:1024px\)\{\.cards\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}\}/);
  assert.match(html, /@media\(min-width:1024px\)\{\.custom-grid\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}\}/);
  assert.doesNotMatch(html, /#about \.shell\{/);
});
