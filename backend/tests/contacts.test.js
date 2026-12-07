import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Templates come from a throwaway copy of the templates app's data folder.
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "empntegral-templates-"));
process.env.TEMPLATES_DATA_DIR = dataDir;
process.env.TEMPLATES_API_URL = "";
process.env.TEMPLATES_API_TOKEN = "";

vi.mock("../src/channels/telegram.js", () => ({ sendAlert: vi.fn(async () => true), escapeHtml: (v) => v }));
vi.mock("../src/channels/email.js", () => ({ sendPhoneReceivedEmail: vi.fn(async () => true) }));

const { createApp } = await import("../src/app.js");
const leadsRepo = await import("../src/db/leads.js");
const { bucketToday, planAfterCall, planAfterTemplate, stageForCategory, endOfToday } = await import(
  "../src/flow/contacts.js"
);
const { clearCatalogCache } = await import("../src/lib/template-catalog.js");

const TZ = "Asia/Jerusalem";
const NOW = new Date("2026-12-07T10:00:00Z");
const day = (n) => new Date(NOW.getTime() + n * 86_400_000).toISOString();

describe("funnel rules", () => {
  it("maps the templates app categories to stages", () => {
    expect(stageForCategory("מתעניין חדש").status).toBe("whatsapp_sent");
    expect(stageForCategory("אחרי שיחת טלפון").status).toBe("follow_up");
    expect(stageForCategory("מעקב").status).toBe("follow_up");
    expect(stageForCategory("הרשמה").status).toBe("registering");
    expect(stageForCategory("תשלום").status).toBeNull();
    expect(stageForCategory("תלמיד פעיל").status).toBe("registered");
    expect(stageForCategory("משהו אחר").status).toBeNull();
  });

  it("a first template moves a new number forward and schedules a follow-up", () => {
    const patch = planAfterTemplate({ status: "phone_received" }, { title: "פתיחה", categoryName: "מתעניין חדש" }, NOW);
    expect(patch.status).toBe("whatsapp_sent");
    expect(patch.last_contact_summary).toBe("נשלחה הודעה: פתיחה");
    expect(patch.next_action_at.toISOString()).toBe(day(2));
  });

  it("never moves a lead backwards", () => {
    const patch = planAfterTemplate({ status: "registering" }, { title: "תזכורת", categoryName: "מעקב" }, NOW);
    expect(patch.status).toBe("registering");
  });

  it("a payment reminder is only logged: same status, no reminder", () => {
    const patch = planAfterTemplate({ status: "registering" }, { title: "תזכורת תשלום", categoryName: "תשלום" }, NOW);
    expect(patch.status).toBe("registering");
    expect(patch.last_contact_summary).toBe("נשלחה הודעה: תזכורת תשלום");
    expect(patch.next_action_at).toBeNull();
  });

  it("unanswered calls retry tomorrow, then back off to a week", () => {
    const first = planAfterCall({ status: "whatsapp_sent", no_answer_count: 0 }, "no_answer", NOW);
    expect(first).toMatchObject({ status: "no_answer", no_answer_count: 1 });
    expect(first.next_action_at.toISOString()).toBe(day(1));

    const third = planAfterCall({ status: "no_answer", no_answer_count: 2 }, "no_answer", NOW);
    expect(third.no_answer_count).toBe(3);
    expect(third.next_action_at.toISOString()).toBe(day(7));
  });

  it("a talk resets the misses and clears a scheduled call", () => {
    const patch = planAfterCall({ status: "call_scheduled", no_answer_count: 2 }, "talked", NOW);
    expect(patch).toMatchObject({ status: "follow_up", no_answer_count: 0, call_time: null });
    expect(patch.next_action_at.toISOString()).toBe(day(3));
  });
});

describe("today buckets", () => {
  const lead = (over) => ({
    phone: "+972501234567",
    status: "phone_received",
    created_at: day(-1),
    last_inbound_at: null,
    last_contact_at: null,
    next_action_at: null,
    call_time: null,
    ...over,
  });

  it("sorts open leads into calls, fresh, due, stale and later", () => {
    const end = endOfToday(TZ, NOW).toISOString();
    const result = bucketToday(
      [
        lead({ id: 1 }),
        lead({ id: 2, created_at: day(-40) }),
        lead({ id: 3, last_contact_at: day(-2), next_action_at: day(-0.1) }),
        lead({ id: 4, last_contact_at: day(-1), next_action_at: day(2) }),
        lead({ id: 5, status: "call_scheduled", call_time: end.replace(/:00\.000Z$/, ":00.000Z"), last_contact_at: day(-1) }),
        lead({ id: 6, status: "call_scheduled", call_time: day(0.2), last_contact_at: day(-1) }),
        lead({ id: 7, status: "registered" }),
        lead({ id: 8, phone: null }),
        // Left the number long ago but wrote again an hour ago: fresh, and first.
        lead({ id: 9, created_at: day(-60), last_inbound_at: day(-0.05) }),
      ],
      TZ,
      NOW,
    );

    expect(result.calls.map((l) => l.id)).toEqual([6]);
    expect(result.fresh.map((l) => l.id)).toEqual([9, 1]);
    expect(result.due.map((l) => l.id)).toEqual([3]);
    expect(result.stale.map((l) => l.id)).toEqual([2]);
    // #4 waits two days, #5's call is tomorrow at midnight.
    expect(result.later).toBe(2);
  });
});

describe("contact API", () => {
  let server;
  let baseUrl;
  let cookie;

  beforeAll(async () => {
    await fs.writeFile(
      path.join(dataDir, "categories.json"),
      JSON.stringify({ version: 1, categories: [{ _id: "c1", name: "מתעניין חדש", isActive: true, sortOrder: 0 }] }),
    );
    await fs.writeFile(
      path.join(dataDir, "templates.json"),
      JSON.stringify({
        version: 1,
        templates: [{ _id: "t1", title: "פתיחה", content: "היי {שם}", categoryId: "c1", isActive: true, isFavorite: true, sortOrder: 0 }],
      }),
    );
    clearCatalogCache();

    server = await new Promise((resolve) => {
      const s = createApp().listen(0, () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "test-password" }),
    });
    cookie = login.headers.getSetCookie().join("; ");
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(dataDir, { recursive: true, force: true });
  });

  const call = (method, url, body) =>
    fetch(baseUrl + url, {
      method,
      headers: { cookie, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });

  it("adds a lead by hand, logs a template and a call, and the today list follows", async () => {
    const created = await call("POST", "/api/leads", { name: "דני", phone: "050-123-4567" });
    expect(created.status).toBe(201);
    const { lead } = await created.json();
    expect(lead).toMatchObject({ phone: "+972501234567", source: "manual" });

    const duplicate = await call("POST", "/api/leads", { phone: "0501234567" });
    expect(duplicate.status).toBe(409);
    expect((await duplicate.json()).lead.id).toBe(lead.id);

    let today = await (await call("GET", "/api/today")).json();
    expect(today.fresh.map((l) => l.id)).toContain(lead.id);

    const catalog = await (await call("GET", "/api/templates")).json();
    expect(catalog.templates[0].title).toBe("פתיחה");

    const sent = await call("POST", `/api/leads/${lead.id}/contact`, { kind: "template", templateId: "t1", body: "היי דני" });
    expect(sent.status).toBe(200);
    expect((await sent.json()).lead).toMatchObject({ status: "whatsapp_sent", last_contact_summary: "נשלחה הודעה: פתיחה" });

    today = await (await call("GET", "/api/today")).json();
    expect([...today.fresh, ...today.due].map((l) => l.id)).not.toContain(lead.id);
    expect(today.later).toBe(1);
    expect(today.handledToday).toBe(1);

    const detail = await (await call("GET", `/api/leads/${lead.id}`)).json();
    expect(detail.messages.at(-1)).toMatchObject({ channel: "whatsapp", body: "היי דני" });

    const talked = await call("POST", `/api/leads/${lead.id}/contact`, { kind: "call", outcome: "registered", note: "מסלול הפקה" });
    expect((await talked.json()).lead).toMatchObject({ status: "registered", next_action_at: null });
  });

  it("previews show the lead's latest message as it is", async () => {
    const messagesRepo = await import("../src/db/messages.js");
    const { lead } = await leadsRepo.createManual({ name: "p", phone: "+972524444444" });
    await messagesRepo.record({ leadId: lead.id, channel: "instagram", direction: "in", body: "כמה עולה הקורס?" });
    await messagesRepo.record({ leadId: lead.id, channel: "instagram", direction: "in", body: "052-444 4444" });
    const today = await (await call("GET", "/api/today")).json();
    expect(today.fresh.find((l) => l.id === lead.id).last_inbound_preview).toBe("052-444 4444");
  });

  it("rejects unknown templates and outcomes", async () => {
    const { lead } = await leadsRepo.createManual({ name: "x", phone: "+972521111111" });
    expect((await call("POST", `/api/leads/${lead.id}/contact`, { kind: "template", templateId: "nope" })).status).toBe(400);
    expect((await call("POST", `/api/leads/${lead.id}/contact`, { kind: "call", outcome: "maybe" })).status).toBe(400);
  });

  it("undo puts the lead back and removes the logged bubble", async () => {
    const { lead } = await leadsRepo.createManual({ name: "z", phone: "+972523333333" });
    const logged = await (await call("POST", `/api/leads/${lead.id}/contact`, { kind: "call", outcome: "not_relevant", note: "בטעות" })).json();
    expect(logged.lead.status).toBe("not_relevant");
    expect(logged.undo).toEqual(expect.any(String));

    const undone = await call("POST", `/api/leads/${lead.id}/undo/${logged.undo}`);
    expect(undone.status).toBe(200);
    expect((await undone.json()).lead).toMatchObject({ status: lead.status, last_contact_at: null, next_action_at: null });
    const detail = await (await call("GET", `/api/leads/${lead.id}`)).json();
    expect(detail.messages.some((m) => m.body.includes("בטעות"))).toBe(false);

    expect((await call("POST", `/api/leads/${lead.id}/undo/${logged.undo}`)).status).toBe(409);
    expect((await call("POST", `/api/leads/${lead.id + 999}/undo/${logged.undo}`)).status).toBe(404);

    const snoozed = await (await call("POST", `/api/leads/${lead.id}/snooze`, { days: 7 })).json();
    const back = await (await call("POST", `/api/leads/${lead.id}/undo/${snoozed.undo}`)).json();
    expect(back.lead).toMatchObject({ next_action_at: null, last_contact_summary: null });
  });

  it("snoozing an uncontacted lead moves it out of today", async () => {
    const { lead } = await leadsRepo.createManual({ name: "y", phone: "+972522222222" });
    const res = await call("POST", `/api/leads/${lead.id}/snooze`, { days: 1 });
    expect(res.status).toBe(200);
    const today = await (await call("GET", "/api/today")).json();
    expect([...today.fresh, ...today.due].map((l) => l.id)).not.toContain(lead.id);
  });
});
