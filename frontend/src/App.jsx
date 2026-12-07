import CommentAutomation from "./components/CommentAutomation.jsx";
import AutomationRules from "./components/AutomationRules.jsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import AppHeader from "./components/AppHeader.jsx";
import LeadDetail from "./components/LeadDetail.jsx";
import LeadList from "./components/LeadList.jsx";
import LoginScreen from "./components/LoginScreen.jsx";
import ToastStack from "./components/ToastStack.jsx";
import useToasts from "./hooks/useToasts.js";
import TodayView from "./components/TodayView.jsx";
import WhatsAppSheet from "./components/WhatsAppSheet.jsx";
import CallSheet from "./components/CallSheet.jsx";
import AddLeadSheet from "./components/AddLeadSheet.jsx";
import LeadSheet from "./components/LeadSheet.jsx";
import BottomNav from "./components/BottomNav.jsx";
import { formatDateTime } from "./lib/datetime.js";

const POLL_MS = 15_000;

/**
 * A call you dialed from the app and have not logged yet. Kept in storage
 * because the phone may unload the app while the dialer is in front; coming
 * back reopens the "how did it go?" question by itself.
 */
const PENDING_CALL_KEY = "emp.pendingCall";
const PENDING_CALL_MAX_MS = 3 * 60 * 60_000;
const readPendingCall = () => {
  try {
    const pending = JSON.parse(localStorage.getItem(PENDING_CALL_KEY) ?? "null");
    return pending && Date.now() - pending.at < PENDING_CALL_MAX_MS ? pending.lead : null;
  } catch { return null; }
};
const savePendingCall = (lead) => { try { localStorage.setItem(PENDING_CALL_KEY, JSON.stringify({ lead, at: Date.now() })); } catch { /* private mode */ } };
const clearPendingCall = () => { try { localStorage.removeItem(PENDING_CALL_KEY); } catch { /* private mode */ } };

/** The home screen shortcut "ליד חדש" opens /#add. */
const wantsAdd = () => window.location.hash === "#add";

/** Telegram alerts link to /#lead-12, so the hash drives the selection. */
const readHash = () => {
  const match = /^#(?:crm\/)?lead-(\d+)$/.exec(window.location.hash);
  return match ? Number(match[1]) : null;
};

// The today list is home: opening the app on the phone lands on what to do now.
const readPage = () => {
  const hash = window.location.hash;
  if (hash.startsWith("#crm")) return "crm";
  if (/^#(messages|lead-)/.test(hash)) return "messages";
  if (hash.startsWith("#automations")) return "automations";
  return "today";
};

export default function App() {
  const [page, setPage] = useState(readPage);
  const [authenticated, setAuthenticated] = useState(null);
  const [meta, setMeta] = useState(null);

  const [leads, setLeads] = useState([]);
  const [counts, setCounts] = useState({});
  const [status, setStatus] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [inboxView, setInboxView] = useState("all");
  const [search, setSearch] = useState("");

  const [selectedId, setSelectedId] = useState(readHash);
  const [detail, setDetail] = useState(null);
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;


  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [automationBusy, setAutomationBusy] = useState(false);

  const { toasts, push, dismiss } = useToasts();

  const [today, setToday] = useState(null);
  const [catalog, setCatalog] = useState(null);
  /** { type: "whatsapp" | "call" | "lead" | "add", lead? } */
  const [sheet, setSheet] = useState(() => (wantsAdd() ? { type: "add" } : null));
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  const [sheetBusy, setSheetBusy] = useState(false);
  /**
   * "שלח לכולם ברצף": a snapshot of the new leads, worked through one
   * WhatsApp sheet after another. Closing the sheet ends it.
   */
  const [queue, setQueue] = useState(null);
  /** Where "back" goes from a lead opened outside the leads list. */
  const returnTo = useRef(null);

  // Kept in a ref so the polling effect does not restart on every keystroke.
  const filters = useRef({ status, search });
  filters.current = { status, search, page };

  const handleError = useCallback(
    (error) => {
      if (error?.status === 401) {
        setAuthenticated(false);
        return;
      }
      push(error?.message ?? "אירעה שגיאה", "error");
    },
    [push],
  );

  useEffect(() => {
    api
      .session()
      // Strict comparison, so anything other than a real "yes" is treated as
      // logged out instead of letting the app render in a broken half state.
      .then((result) => setAuthenticated(result?.authenticated === true))
      .catch(() => setAuthenticated(false));
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    api.meta().then(setMeta).catch(handleError);
  }, [authenticated, handleError]);

  // Debounce typing so a search does not fire a request per character.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadLeads = useCallback(async () => {
    const { status: s, search: q, page: currentPage } = filters.current;
    if (currentPage === "today") {
      const result = await api.today();
      if (filters.current.page === "today") setToday(result);
      return;
    }
    if (currentPage === "automations") return;
    const result = await api.leads({ status: s, search: q, hasPhone: currentPage === "crm" });
    if (filters.current.page !== currentPage) return;
    setLeads(result.leads);
    setCounts(result.counts);
  }, []);

  const loadDetail = useCallback(async (id) => {
    if (id === null) {
      setDetail(null);
      return;
    }
    const result = await api.lead(id);
    if (selectedRef.current === id) setDetail(result);
  }, []);

  const refresh = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setRefreshing(true);
      try {
        await Promise.all([loadLeads(), loadDetail(selectedId), api.meta().then(setMeta)]);
      } catch (error) {
        if (!silent) handleError(error);
      } finally {
        setRefreshing(false);
        setLoading(false);
      }
    },
    [handleError, loadDetail, loadLeads, selectedId],
  );

  useEffect(() => {
    if (!authenticated) return undefined;

    setLoading(true);
    void refresh({ silent: true });

    const timer = setInterval(() => void refresh({ silent: true }), POLL_MS);
    return () => clearInterval(timer);
  }, [authenticated, page, status, search, selectedId, refresh]);

  // Coming back from WhatsApp or the dialer should show the updated list at once.
  useEffect(() => {
    if (!authenticated) return undefined;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void refresh({ silent: true });
      const pending = readPendingCall();
      if (pending && !sheetRef.current) setSheet({ type: "call", lead: pending });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [authenticated, refresh]);

  useEffect(() => {
    const onHashChange = () => {
      setSelectedId(readHash());
      setPage(readPage());
      setQueue(null);
      if (wantsAdd()) {
        history.replaceState(null, "", "#today");
        setSheet({ type: "add" });
      } else setSheet(null);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const select = useCallback((id) => {
    selectedRef.current = id;
    setSelectedId(id);
    window.location.hash = id === null ? page : page === "crm" ? `crm/lead-${id}` : `lead-${id}`;
  }, [page]);

  useEffect(() => { setStatus(""); setInboxView("all"); }, [page]);

  const navigate = target => {
    setPage(target); setSelectedId(null); selectedRef.current = null;
    setStatus(""); setInboxView("all"); setSearchInput("");
    window.location.hash = target;
  };

  const patchLead = useCallback(
    async (patch) => {
      if (selectedId === null) return;
      setBusy(true);
      try {
        await api.patchLead(selectedId, patch);
        await Promise.all([loadLeads(), loadDetail(selectedId)]);
        push("נשמר");
        return true;
      } catch (error) {
        handleError(error);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [handleError, loadDetail, loadLeads, push, selectedId],
  );

  const addNote = useCallback(
    async (body) => {
      if (selectedId === null) return;
      setBusy(true);
      try {
        const result = await api.addNote(selectedId, body);
        setDetail((current) => (current?.lead.id === selectedId ? { ...current, messages: result.messages } : current));
        return true;
      } catch (error) {
        handleError(error);
      } finally {
        setBusy(false);
      }
    },
    [handleError, selectedId],
  );

  useEffect(() => {
    if (page === "automations" || !detail || detail.lead.id !== selectedId || !detail.lead.has_unread || !detail.lead.last_inbound_at) return;
    const { id, last_inbound_at } = detail.lead;
    void api.markRead(id, last_inbound_at).then(() => {
      setLeads(current => current.map(lead => lead.id === id && lead.last_inbound_at === last_inbound_at ? { ...lead, has_unread: false } : lead));
    }).catch(handleError);
  }, [selectedId, detail?.lead.id]);

  // ---- Manual follow-up actions, shared by the today list and the lead card ----

  const loadCatalog = useCallback(async (fresh = false) => {
    try { setCatalog(await api.templates(fresh)); }
    catch (error) { handleError(error); setCatalog({ configured: true, categories: [], templates: [], error: "load_failed" }); }
  }, [handleError]);

  // A dialed call that was never logged comes back when the app opens again.
  useEffect(() => {
    if (!authenticated) return;
    if (wantsAdd()) { history.replaceState(null, "", "#today"); return; }
    const pending = readPendingCall();
    if (pending && !sheetRef.current) setSheet({ type: "call", lead: pending });
  }, [authenticated]);

  const undoContact = useCallback(async (leadId, eventId) => {
    try {
      await api.undo(leadId, eventId);
      push("בוטל");
      await Promise.all([loadLeads(), selectedRef.current ? loadDetail(selectedRef.current) : null]);
    } catch (error) { handleError(error); }
  }, [handleError, loadDetail, loadLeads, push]);

  const afterContact = useCallback(async (message, leadId, undo) => {
    setSheet(null);
    push(message, "info", undo ? { label: "בטל", run: () => void undoContact(leadId, undo) } : null);
    await Promise.all([loadLeads(), selectedRef.current ? loadDetail(selectedRef.current) : null]).catch(handleError);
  }, [handleError, loadDetail, loadLeads, push, undoContact]);

  const runSheet = useCallback(async (work) => {
    setSheetBusy(true);
    try { await work(); }
    catch (error) { handleError(error); }
    finally { setSheetBusy(false); }
  }, [handleError]);

  const nextLabel = (lead) => lead.next_action_at ? ` · אזכיר ב-${formatDateTime(lead.next_action_at, meta?.timezone ?? "Asia/Jerusalem").slice(0, 5)}` : "";

  const snooze = (lead, days) => {
    void runSheet(async () => {
      const result = await api.snooze(lead.id, days);
      await afterContact(days === 1 ? "אזכיר מחר" : `אזכיר בעוד ${days} ימים`, lead.id, result.undo);
    });
  };

  const contactActions = {
    whatsapp: (lead) => { setSheet({ type: "whatsapp", lead }); if (!catalog) void loadCatalog(); },
    /** Tapping "חייג": the dialer opens, and the question waits for your return. */
    call: (lead) => { savePendingCall(lead); setSheet({ type: "call", lead }); },
    logCall: (lead) => setSheet({ type: "call", lead }),
    snooze,
    queue: (leads) => {
      setQueue({ leads, index: 0 });
      setSheet({ type: "whatsapp", lead: leads[0] });
      if (!catalog) void loadCatalog();
    },
    details: (lead) => setSheet({ type: "lead", lead }),
    open: (lead) => { setSheet(null); returnTo.current = page; window.location.hash = `crm/lead-${lead.id}`; },
  };

  /** Opens the next lead in the queue, or ends it after the last one. */
  const advanceQueue = (current) => {
    const next = current.index + 1;
    if (next >= current.leads.length) {
      setQueue(null);
      push(`סיימת את הרשימה: ${current.leads.length} לידים`);
      return;
    }
    setQueue({ ...current, index: next });
    setSheet({ type: "whatsapp", lead: current.leads[next] });
  };

  const onWhatsAppSent = ({ template, body, name }) => {
    const lead = sheet.lead;
    const current = queue;
    void runSheet(async () => {
      if (name && !lead.name) await api.patchLead(lead.id, { name });
      const result = await api.logContact(lead.id, template ? { kind: "template", templateId: template.id, body } : { kind: "message" });
      await afterContact(`תועד: ${result.lead.last_contact_summary}${nextLabel(result.lead)}`, lead.id, result.undo);
      // Waiting for you when you come back from WhatsApp.
      if (current) advanceQueue(current);
    });
  };

  const closeSheet = () => { setSheet(null); setQueue(null); };

  const onCallDone = (outcome, note) => {
    const lead = sheet.lead;
    void runSheet(async () => {
      const result = await api.logContact(lead.id, { kind: "call", outcome, ...(note ? { note } : {}) });
      clearPendingCall();
      await afterContact(`תועד: ${result.lead.last_contact_summary}${nextLabel(result.lead)}`, lead.id, result.undo);
    });
  };


  const onSaveNotes = (notes) => {
    const lead = sheet.lead;
    void runSheet(async () => {
      const result = await api.patchLead(lead.id, { notes });
      setSheet({ type: "lead", lead: result.lead });
      push("ההערה נשמרה");
      await loadLeads();
    });
  };

  const onCreateLead = (input) => {
    void runSheet(async () => {
      try {
        const { lead } = await api.createLead(input);
        await afterContact("הליד נוסף");
        setSheet({ type: "whatsapp", lead });
        if (!catalog) void loadCatalog();
      } catch (error) {
        if (error?.status === 409 && error.body?.lead) {
          push("המספר כבר קיים, פותח את הליד");
          contactActions.open(error.body.lead);
          return;
        }
        throw error;
      }
    });
  };

  const toggleAutomation = async () => {
    if (!meta || automationBusy) return;
    setAutomationBusy(true);
    try {
      const result = await api.setAutomation(!meta.automationEnabled);
      setMeta((current) => ({ ...current, ...result }));
      push(result.automationEnabled ? "המענה האוטומטי הופעל להודעות חדשות" : "המענה האוטומטי כבוי; הודעות ממשיכות להישמר");
    } catch (error) { handleError(error); }
    finally { setAutomationBusy(false); }
  };

  const saveTriggerRules = async (rules) => {
    try {
      const result = await api.setTriggerRules(rules);
      setMeta(current => ({ ...current, ...result }));
      push("כללי המענה נשמרו");
      return true;
    } catch (error) { handleError(error); return false; }
  };

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    setAuthenticated(false);
    setDetail(null);
    setLeads([]);
  }, []);

  if (authenticated === null) {
    return <div className="boot">טוען...</div>;
  }

  if (!authenticated) {
    return (
      <>
        <LoginScreen onAuthenticated={() => setAuthenticated(true)} />
        <ToastStack toasts={toasts} onDismiss={dismiss} />
      </>
    );
  }

  return (
    <div className={`shell page-${page} ${(page === "crm" || page === "messages") && selectedId ? "has-detail" : ""}`}>
      <AppHeader
        meta={meta}
        onToggleAutomation={toggleAutomation}
        page={page}
        onNavigate={navigate}
        automationBusy={automationBusy}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        onLogout={() => void logout()}
      />

      {page === "automations" && <main className="automation-home">
        <header className="automation-home__heading"><div><h1>אוטומציות אינסטגרם</h1><p>בחר מתי לענות ומה לשלוח.</p></div><span className="automation-state">{meta?.automationEnabled ? "המענה האוטומטי פעיל" : "המענה האוטומטי כבוי: לא עונים לכלום"}</span></header>
        <div className="automation-home__grid">
          <article className="automation-card"><span className="automation-card__category">הודעות פרטיות</span><h2>מענה לפנייה נכנסת</h2><p>שולח תשובה כשהודעה חדשה מתאימה לביטויים שבחרת.</p><div className="automation-card__preview"><small>נוסח הפתיחה</small><p dir="auto">{meta?.welcomeText || "טוען…"}</p></div>
      <AutomationRules rules={meta?.triggerRules} templates={meta?.triggerTemplates} onSave={saveTriggerRules} welcomeText={meta?.welcomeText} onError={handleError} onWelcomeSaved={result => { setMeta(current => ({ ...current, ...result })); push("הודעת הפתיחה נשמרה"); }} />
          </article>
          <article className="automation-card"><span className="automation-card__category">תגובות לרילז</span><h2>מתגובה לשיחה בפרטי</h2><p>תגובה ציבורית ולאחריה הודעה פרטית, לפי הרילז והמילים שבחרת.</p><div className="automation-card__preview"><small>ההודעה הפרטית שנשלחת</small><p dir="auto">{(meta?.commentSettings?.overrides?.find(rule => rule.enabled) ?? meta?.commentSettings)?.privateText || "טוען…"}</p></div>
      <CommentAutomation settings={meta?.commentSettings} failed={meta?.failedCommentRuns} onError={handleError} onSaved={result => { setMeta(current => ({ ...current, ...result })); push("הגדרות התגובות נשמרו"); }} />
          </article>
        </div>
        <div className="automation-home__foot"><p>צפייה במה שהתקבל ובתשובות שנשלחו</p><button type="button" className="btn" onClick={() => navigate("messages")}>פתח הודעות</button></div>
      </main>}
      {page === "today" && <TodayView today={today} timezone={meta?.timezone ?? "Asia/Jerusalem"} actions={contactActions} onAddLead={() => setSheet({ type: "add" })} onRefresh={() => refresh({ silent: true })} />}
      {(page === "crm" || page === "messages") && <main className="workspace">

        <LeadList
          crm={page === "crm"}
          leads={page === "crm" ? leads.filter(lead => lead.phone?.trim()) : leads}
          counts={counts}
          statuses={meta?.statuses ?? []}
          activeStatus={status}
          onStatusChange={setStatus}
          search={searchInput}
          onSearchChange={setSearchInput}
          selectedId={selectedId}
          onSelect={select}
          loading={loading}
          inboxView={inboxView}
          onInboxViewChange={setInboxView}
        />

        {detail && detail.lead.id === selectedId && (page !== "crm" || detail.lead.phone?.trim()) ? (
          <LeadDetail
            key={page + ":" + detail.lead.id}
            crm={page === "crm"}
            detail={detail}
            statuses={meta?.statuses ?? []}
            timezone={meta?.timezone ?? "Asia/Jerusalem"}
            onPatch={patchLead}
            onWhatsApp={contactActions.whatsapp}
            onCall={contactActions.call}
            onAddNote={addNote}
            onClose={() => {
              const back = returnTo.current;
              returnTo.current = null;
              if (back && back !== page) navigate(back); else select(null);
            }}
            busy={busy}
          />
        ) : (
          <section className="panel panel--placeholder">
            <p>{selectedId && page === "crm" && detail && !detail.lead.phone?.trim() ? "פנייה ללא מספר טלפון מופיעה בעמוד ההודעות בלבד" : selectedId ? "טוען שיחה…" : "בחר פנייה כדי לקרוא את השיחה ולטפל בה"}</p>
          </section>
        )}
      </main>}

      {sheet?.type === "whatsapp" && <WhatsAppSheet key={sheet.lead.id} lead={sheet.lead} catalog={catalog} onReload={() => void loadCatalog(true)} onSent={onWhatsAppSent} onClose={closeSheet} queue={queue ? { position: queue.index + 1, total: queue.leads.length, onSkip: () => advanceQueue(queue) } : null} />}
      {sheet?.type === "call" && <CallSheet lead={sheet.lead} busy={sheetBusy} onDone={onCallDone} onClose={() => { clearPendingCall(); setSheet(null); }} />}
      {sheet?.type === "lead" && <LeadSheet key={sheet.lead.id} lead={sheet.lead} timezone={meta?.timezone ?? "Asia/Jerusalem"} busy={sheetBusy} onWhatsApp={contactActions.whatsapp} onCall={contactActions.call} onLogCall={() => setSheet({ type: "call", lead: sheet.lead })} onSnooze={(days) => snooze(sheet.lead, days)} onSaveNotes={onSaveNotes} onOpenFull={() => contactActions.open(sheet.lead)} onClose={() => setSheet(null)} />}
      {sheet?.type === "add" && <AddLeadSheet busy={sheetBusy} onCreate={onCreateLead} onClose={() => setSheet(null)} />}

      <BottomNav page={page} onNavigate={navigate} badges={{ today: today ? today.calls.length + today.fresh.length + today.due.length : 0 }} />
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
