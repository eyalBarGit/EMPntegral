import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { logger } from "../logger.js";

/**
 * Read-only view of the message templates managed in the "EMP- whatsapp" app.
 * EMPntegral never edits them; it only needs the text and the category, since
 * the category says which stage of the funnel a sent message belongs to.
 *
 * @typedef {{ id: string, name: string }} TemplateCategory
 * @typedef {{ id: string, title: string, content: string, categoryId: string|null, isFavorite: boolean }} Template
 * @typedef {{ configured: boolean, categories: TemplateCategory[], templates: Template[], error?: string }} Catalog
 */

const CACHE_MS = 60_000;
let cache = null;

export const templatesConfigured = () =>
  Boolean((config.TEMPLATES_API_URL && config.TEMPLATES_API_TOKEN) || config.TEMPLATES_DATA_DIR);

async function fromApi() {
  const url = `${config.TEMPLATES_API_URL.replace(/\/+$/, "")}/api/integration/catalog`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${config.TEMPLATES_API_TOKEN}` },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`templates API answered ${response.status}`);
  const body = await response.json();
  return body.data;
}

/** Same JSON files the templates app writes, read without going through it. */
async function fromDataDir() {
  const read = async (name) =>
    JSON.parse(await fs.readFile(path.join(config.TEMPLATES_DATA_DIR, name), "utf8"));
  const [{ categories = [] }, { templates = [] }] = await Promise.all([
    read("categories.json"),
    read("templates.json"),
  ]);
  const bySort = (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  return {
    categories: categories
      .filter((c) => c.isActive !== false)
      .sort(bySort)
      .map((c) => ({ id: c._id, name: c.name })),
    templates: templates
      .filter((t) => t.isActive !== false)
      .sort(bySort)
      .map((t) => ({
        id: t._id,
        title: t.title,
        content: t.content,
        categoryId: t.categoryId ?? null,
        isFavorite: Boolean(t.isFavorite),
      })),
  };
}

/** @returns {Promise<Catalog>} */
export async function getCatalog({ fresh = false } = {}) {
  if (!templatesConfigured()) return { configured: false, categories: [], templates: [] };
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value;

  try {
    const data =
      config.TEMPLATES_API_URL && config.TEMPLATES_API_TOKEN ? await fromApi() : await fromDataDir();
    const value = {
      configured: true,
      categories: Array.isArray(data?.categories) ? data.categories : [],
      templates: Array.isArray(data?.templates) ? data.templates : [],
    };
    cache = { at: Date.now(), value };
    return value;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn("Could not load message templates", { message });
    // A stale list is far more useful on the phone than an empty one.
    if (cache) return cache.value;
    return { configured: true, categories: [], templates: [], error: message };
  }
}

/** Finds a template and the name of its category. */
export async function findTemplate(id) {
  const catalog = await getCatalog();
  const template = catalog.templates.find((t) => t.id === id);
  if (!template) return null;
  const category = catalog.categories.find((c) => c.id === template.categoryId);
  return { template, categoryName: category?.name ?? "" };
}

/** Test hook. */
export const clearCatalogCache = () => {
  cache = null;
};
