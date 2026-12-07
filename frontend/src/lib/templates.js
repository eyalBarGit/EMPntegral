/**
 * Template helpers, matching the syntax of the "EMP- whatsapp" app: {שם}.
 * Spaces inside the braces are ignored, so { שם } and {שם} are one variable.
 */
const VARIABLE_PATTERN = /\{([^{}]*)\}/g;
const clean = (name) => name.trim().replace(/\s+/g, " ");

/** Variables filled automatically from the lead's name. */
export const NAME_VARIABLES = ["שם", "שם התלמיד", "שם פרטי", "שם המתעניין"];

export function extractVariables(content) {
  const found = [];
  for (const match of String(content ?? "").matchAll(VARIABLE_PATTERN)) {
    const name = clean(match[1]);
    if (name && !found.includes(name)) found.push(name);
  }
  return found;
}

/** Fills the known variables and leaves the rest visible, so gaps are obvious. */
export function fillTemplate(content, values) {
  return String(content ?? "").replace(VARIABLE_PATTERN, (match, raw) => {
    const value = values[clean(raw)];
    return value === undefined || String(value).trim() === "" ? match : String(value);
  });
}

/** Variables a person still has to type: everything except the name. */
export const manualVariables = (content) =>
  extractVariables(content).filter((name) => !NAME_VARIABLES.includes(name));

/** "Moshe Cohen" -> "Moshe". Instagram display names are often full names. */
export function firstName(lead) {
  const raw = String(lead?.name ?? "").trim();
  if (!raw) return "";
  const word = raw.split(/\s+/)[0];
  // Leave names that are mostly symbols or emoji for the user to type.
  return /[\p{L}]{2,}/u.test(word) ? word : "";
}

export const nameValues = (name) => Object.fromEntries(NAME_VARIABLES.map((key) => [key, name]));

export function whatsappUrl(phone, text) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return text ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : `https://wa.me/${digits}`;
}
