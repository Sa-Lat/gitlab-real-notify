// GitLab Real Notify – Service Worker
//
// Bildet GitLabs Benachrichtigungsstufe „Participate“ als Browser-
// Benachrichtigungen nach. GitLab hat dafür keine API, also wird jede Minute
// abgefragt, was dich betrifft:
//   1. Todos: Erwähnungen, Zuweisungen, Review-Anfragen, rote Pipelines …
//   2. Threads, in denen du kommentiert hast (/events?action=commented)
//   3. MRs und Issues, die du angelegt hast, die dir zugewiesen sind oder in
//      denen du Reviewer bist
// Für alles aus 2 und 3, was sich seit der letzten Abfrage geändert hat,
// werden die neuen Kommentare geholt und Statuswechsel (gemergt, geschlossen)
// erkannt. Optional dazu: neue MRs (ohne Draft) in ausgewählten Gruppen und
// Projekten, siehe checkNewMrs().
//
// Nur lesen: Jede Anfrage an GitLab läuft über get(), und get() kennt nur
// GET. Der Token braucht deshalb nur read_api. Keinen Schreibzugriff
// ergänzen, auch keinen bequemen — die Suite „Nur lesen“ wacht darüber.

// Texte (I18N, tr, langOf). Chrome: Service Worker lädt nach; Firefox lädt
// i18n.js vorher als eigenes background-Script, dort gibt es kein importScripts.
if (typeof I18N === "undefined" && typeof importScripts === "function") importScripts("i18n.js");

const POLL = "poll";
// Wählbare Abfrage-Abstände in Minuten (Einstellungen). Unter 1 Minute lassen
// Chrome und Firefox wiederkehrende Alarme nicht zuverlässig zu.
const INTERVALS = [1, 2, 5, 10, 15, 30];
const DEFAULT_INTERVAL = 1;
const DAY = 86400000;
// shortcut: Threads, in denen du nur kommentiert hast, fallen nach 30 Tagen
// ohne Aktivität aus der Beobachtung. Hochsetzen, wenn alte Threads fehlen —
// jedes Projekt darin kostet pro Abfrage einen Aufruf.
const WATCH_DAYS = 30;
const OVERLAP_MS = 2 * 60000; // Uhrenversatz zwischen Rechner und GitLab abfangen
const HISTORY_MAX = 200; // ein Tag Abwesenheit mit viel Betrieb passt rein
// Kurz nach dem Entsperren steht das Netz (WLAN, VPN) oft noch nicht. Solche
// Aussetzer zeigen wir erst, wenn der letzte Erfolg so lange her ist —
// mindestens 5 Minuten, bei langsamem Takt zwei verpasste Abfragen.
const NET_GRACE_MS = 5 * 60000;
// shortcut: bekannte MRs ohne Aktivität seit 180 Tagen werden vergessen;
// tauchen sie danach wieder auf, kommen sie einmal als „neu“.
const SEEN_DAYS = 180;
const BURST_MAX = 5; // mehr neue Ereignisse auf einmal -> eine Sammelmeldung
// Liegengebliebene MRs (Einstellungen): so lange ohne Reviewer offen, dann
// einmal am Tag erinnern. Wählbar in Stunden; Standard ein Tag.
const STALE_HOURS = [4, 8, 24, 48, 72, 168];
const STALE_DEFAULT = 24;
// shortcut: die Erinnerung kommt fest ab 8 Uhr (Uhr dieses Rechners);
// einstellbar machen, wenn jemand früher oder später anfängt.
const STALE_FROM_HOUR = 8;
const IIDS_PER_CALL = 50; // hält die URL kurz
// Sammeln bis Ruhe: Kommentare und Pushes in einem MR/Issue kommen erst, wenn
// dort so lange nichts mehr dazukam — wer Threads einzeln abarbeitet, erzeugt
// eine Meldung statt vieler. Spätestens nach SETTLE_MAX_MS kommt sie trotzdem.
const SETTLE_MS = 10 * 60000;
const SETTLE_MAX_MS = 60 * 60000;

// Systemnotizen, für die GitLab bei „Participate“ auch eine Mail schickt.
// Label-, Meilenstein- und Beschreibungsänderungen gehören nicht dazu.
// Gemergt/geschlossen kommen nicht als Notiz, sondern aus dem Statuswechsel.
// „Draft entfernt“ steht nicht hier: das erkennt pollNow() am Feld `draft`.
// Zuweisungen an andere fehlen bewusst: was dich betrifft, kommt als To-do.
const SYSTEM_NOTE_RE = /^(added \d+ (new )?commits?|approved this merge request|unapproved this merge request)/i;
// Nur um herauszufinden, wer das Draft entfernt hat. GitLab schreibt
// „marked this merge request as **ready**“, ältere Versionen „… as ready“
// oder „unmarked as a **Work In Progress**“.
const READY_NOTE_RE = /^(marked this merge request as \**ready|unmarked as a \**work in progress)/i;

// Sprache der Meldungen; pollNow() setzt sie aus den Einstellungen. Läuft
// alles über serial(), also kein Durcheinander zwischen zwei Abfragen.
let lang = "en";
function tx(key, vars) {
  return tr(lang, key, vars);
}

// Alternative Bot-Nutzer (z. B. ein Bot, der für dich kommentiert): ihre
// Aktivität wird nicht gemeldet, ihre Antworten zählen bei „Erledigte
// entfernen“ als deine. Setzen pollNow() und dismissDone() über loadIgnored().
let ignored = new Set();
// Wichtige Labels (Einstellungen): stehen an der Meldung vorn und fallen beim Kürzen nie weg.
let isImportant = () => false;
// Im Popup stummgeschaltete MRs (Link ohne #…): keine Aktivität, keine Erinnerung; To-dos kommen weiter.
let quietMrs = new Set();
function loadIgnored(settings) {
  ignored = new Set(((settings && settings.ignoreUsers) || []).filter((u) => u.on).map((u) => u.name.toLowerCase()));
  quietMrs = new Set(((settings && settings.mutedMrs) || []).filter((m) => m.on !== false).map((m) => m.url));
  isImportant = importantMatcher(settings && settings.importantLabels); // mit * als Platzhalter
}
function muted(user) {
  return !!user && ignored.has(String(user.username || "").toLowerCase());
}

// ---------- GitLab, nur lesend ----------

// Die einzige Stelle, die GitLab anfragt. Methode fest auf GET.
async function get(settings, path, params) {
  const url = new URL("api/v4/" + path, settings.url.replace(/\/*$/, "/"));
  for (const [k, v] of Object.entries(params || {})) {
    for (const x of [].concat(v)) url.searchParams.append(k, x);
  }
  const res = await fetch(url.toString(), {
    method: "GET",
    headers: { "PRIVATE-TOKEN": settings.token }
  });
  if (!res.ok) {
    const err = new Error("GET " + path + " -> " + res.status);
    err.status = res.status;
    err.retryAfter = Number(res.headers.get("Retry-After")) || 0;
    throw err;
  }
  return { data: await res.json(), next: res.headers.get("x-next-page") };
}

// x-next-page folgen. maxPages deckelt den Erstabruf von 30 Tagen Kommentaren.
async function pages(settings, path, params, maxPages) {
  const out = [];
  let page = 1;
  for (let i = 0; i < (maxPages || 5) && page; i++) {
    const res = await get(settings, path, Object.assign({ per_page: 100, page }, params));
    out.push(...res.data);
    page = Number(res.next) || 0;
  }
  return out;
}

// ---------- Kleinkram ----------

function kindOf(type) {
  return type === "MergeRequest" ? "mr" : type === "Issue" ? "issue" : null;
}

function keyOf(pid, kind, iid) {
  return kind + ":" + pid + ":" + iid;
}

function refOf(kind, iid) {
  return (kind === "mr" ? "!" : "#") + iid;
}

function isoDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Eine Erwähnung erzeugt bei GitLab ein Todo, das wir ohnehin melden —
// die Notiz dazu also nicht zusätzlich.
function mentions(body, username) {
  return new RegExp("@" + escapeRegex(username) + "(?![\\w-]|\\.[\\w-])", "i").test(body || "");
}

// Notiz-Texte sind Markdown mit eingestreutem HTML (Systemnotizen zu Commits
// etwa „<ul><li>sha - msg</li></ul> [Compare with previous version](…)“).
// Die Meldung zeigt nur Text. Titel laufen nicht hier durch: „Fix <Button>“
// ist dort Inhalt, kein Markup.
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", nbsp: " " };
// Erst kürzen: die Muster unten brauchen bei vielen „<“ oder „[“ quadratisch
// lange — ein 1-MB-Kommentar legte sonst jede Abfrage lahm. Gezeigt werden
// ohnehin höchstens 160 Zeichen.
function bodyText(md) {
  return String(md || "").slice(0, 2000)
    .replace(/\[Compare with previous version\]\([^)]*\)/gi, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1") // Links und Bilder -> ihr Text
    .replace(/```[\s\S]*?```/g, " … ")          // Codeblöcke sprengen jede Meldung
    .replace(/\*\*|__|`/g, "")                  // fett und Code; # und _ bleiben (#123, snake_case)
    .replace(/<li[^>]*>/gi, " · ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m, e) => ENTITIES[e]);
}

function plain(text, max) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

// Labels für die Liste im Popup, gedeckelt: höchstens 8 Einträge (bei mehr
// 7 und „+N“), je höchstens 40 Zeichen — hält den Verlauf im Speicher klein,
// egal wie viele Labels ein MR hat. Was in die Zeile passt, misst das Popup.
const LABELS_MAX = 8;
function labelsOf(list) {
  const hot = (n) => isImportant(n);
  const names = (Array.isArray(list) ? list : [])
    .map((l) => String((typeof l === "string" ? l : l && l.name) || "").trim()).filter(Boolean)
    .sort((a, b) => hot(b) - hot(a)) // wichtige zuerst, sonst Reihenfolge wie in GitLab
    .map((n) => plain(n, 40));
  return names.length > LABELS_MAX ? names.slice(0, LABELS_MAX - 1).concat("+" + (names.length - LABELS_MAX + 1)) : names;
}

// Nur http(s) als Ziel — die Links kommen aus der API und landen in Tabs.
function safeUrl(u) {
  return /^https?:\/\//i.test(u || "") ? u : null;
}

function remember(items, pid, kind, iid, at) {
  if (!kind || !pid || !iid) return;
  const k = keyOf(pid, kind, iid);
  const it = items[k] || (items[k] = { pid, kind, iid, touched: 0 });
  it.touched = Math.max(it.touched, at);
}

// ---------- Was zählt als Ereignis ----------

function relevantNote(note, me) {
  if (!note.author || note.author.id === me.id || muted(note.author)) return false;
  if (mentions(note.body, me.username)) return false;
  return !note.system || SYSTEM_NOTE_RE.test(note.body || "");
}

function noteEvent(note, item) {
  const who = note.author.name;
  return {
    title: refOf(item.kind, item.iid) + " " + plain(item.title, 80),
    message: who + (note.system ? " " : ": ") + plain(bodyText(note.body), 160),
    url: safeUrl(item.url && item.url + "#note_" + note.id),
    at: Date.parse(note.created_at) // wann es passiert ist, nicht wann wir gefragt haben
  };
}

// Mehrere neue Kommentare in einem MR/Issue (typisch: ein abgeschicktes Review
// mit vielen Anmerkungen) -> eine Meldung, Link auf den ersten.
function commentsEvent(notes, item) {
  const who = [...new Set(notes.map((n) => n.author.name))].join(", ");
  return {
    title: refOf(item.kind, item.iid) + " " + plain(item.title, 80),
    message: who + ": " + tx("comments", { n: notes.length }) + " · " + plain(bodyText(notes[0].body), 120),
    url: safeUrl(item.url && item.url + "#note_" + notes[0].id),
    notes: notes.map((n) => n.id), // für „Erledigte entfernen“: alle, nicht nur der verlinkte
    at: Date.parse(notes[notes.length - 1].created_at)
  };
}

// Alles, was eine Abfrage zu einem MR/Issue findet, wird eine Meldung:
// Statuswechsel, dann Kommentare, dann Systemnotizen, verbunden mit „ · “.
// Gibt es nur eine Sorte, bleibt es bei der bisherigen, ausführlicheren Form.
function itemEvent(item, stateEv, comments, system) {
  const commits = new Map(); // Autor -> Anzahl; mehrere Pushes zählen zusammen
  const commitNotes = new Map();
  const others = [];
  const seen = new Set();
  for (const n of system) {
    const m = /^added (\d+) (?:new )?commits?/i.exec(n.body || "");
    if (m) {
      commits.set(n.author.name, (commits.get(n.author.name) || 0) + Number(m[1]));
      commitNotes.set(n.author.name, (commitNotes.get(n.author.name) || []).concat(n));
    } else {
      const text = noteEvent(n, item).message;
      if (!seen.has(text)) { seen.add(text); others.push(n); }
    }
  }
  const sysParts = [];
  for (const [name, notes] of commitNotes) {
    sysParts.push({ note: notes[0], text: notes.length === 1 ? noteEvent(notes[0], item).message
      : tx("addedCommits", { name, n: commits.get(name) }) });
  }
  for (const n of others) sysParts.push({ note: n, text: noteEvent(n, item).message });

  const kinds = (stateEv ? 1 : 0) + (comments.length ? 1 : 0) + (sysParts.length ? 1 : 0);
  if (!kinds) return null;
  if (kinds === 1 && stateEv) return stateEv;
  if (kinds === 1 && comments.length) return comments.length === 1 ? noteEvent(comments[0], item) : commentsEvent(comments, item);
  if (kinds === 1 && sysParts.length === 1) return Object.assign(noteEvent(sysParts[0].note, item), { message: sysParts[0].text });

  const parts = [];
  if (stateEv) parts.push(stateEv.message);
  if (comments.length === 1) parts.push(plain(noteEvent(comments[0], item).message, 90));
  else if (comments.length) {
    parts.push([...new Set(comments.map((n) => n.author.name))].join(", ") + ": " + tx("comments", { n: comments.length }));
  }
  for (const p of sysParts) parts.push(p.text);
  const first = comments[0] || (sysParts[0] && sysParts[0].note);
  return {
    title: refOf(item.kind, item.iid) + " " + plain(item.title, 80),
    message: parts.join(" · "),
    url: safeUrl(item.url && (first ? item.url + "#note_" + first.id : item.url)),
    notes: comments.map((n) => n.id),
    at: Math.max(stateEv ? stateEv.at || 0 : 0, ...comments.concat(system).map((n) => Date.parse(n.created_at) || 0))
  };
}

function todoEvent(todo) {
  const kind = kindOf(todo.target_type);
  const t = todo.target || {};
  const what = I18N.en["todo." + todo.action_name] ? tx("todo." + todo.action_name) : todo.action_name;
  const body = todo.body && todo.action_name !== "build_failed" ? ": " + plain(bodyText(todo.body), 120) : "";
  // Hier ist der „Autor“ meist man selbst (wer die Pipeline ausgelöst hat) —
  // „Ben pipeline failed“ liest sich, als hätte jemand anderes etwas getan.
  const noAuthor = ["build_failed", "unmergeable", "merge_train_removed"].includes(todo.action_name);
  return {
    title: (kind ? refOf(kind, t.iid) + " " : "") + plain(t.title || todo.project && todo.project.name, 80),
    message: noAuthor ? what.charAt(0).toUpperCase() + what.slice(1) + body
      : (todo.author ? todo.author.name + " " : "") + what + body,
    url: safeUrl(todo.target_url),
    at: Date.parse(todo.created_at),
    todo: true, // wartet auf dich: steht im Popup oben
    labels: labelsOf(t.labels)
  };
}

// Statuswechsel, die nicht von dir selbst kamen.
function stateEvent(x, kind, me) {
  const actor = x.state === "merged" ? (x.merge_user || x.merged_by)
    : x.state === "closed" ? x.closed_by : null;
  if (actor && (actor.id === me.id || muted(actor))) return null;
  const key = { merged: "merged", closed: "closed", opened: "reopened" }[x.state];
  if (!key) return null;
  return {
    title: refOf(kind, x.iid) + " " + plain(x.title, 80),
    message: tx(key) + (actor ? tx("by", { name: actor.name }) : ""),
    url: safeUrl(x.web_url),
    at: Date.parse(x.merged_at || x.closed_at || x.updated_at)
  };
}

// since: Beginn des Abfragefensters. Älter angelegt heißt: war bisher Draft
// und ist jetzt bereit — dann „Bereit für Review“ statt „Neuer MR“.
function newMrEvent(x, path, since) {
  const ready = Date.parse(x.created_at) < Date.parse(since);
  return {
    title: refOf("mr", x.iid) + " " + plain(x.title, 80),
    message: tx(ready ? "readyMr" : "newMr", { path }) + (x.author ? tx("by", { name: x.author.name }) : ""),
    url: safeUrl(x.web_url),
    newMr: true, // für „Erledigte entfernen“: mit Reviewer kümmert sich schon jemand
    at: Date.parse(x.updated_at), // neu angelegt oder gerade auf Ready gesetzt
    labels: labelsOf(x.labels)
  };
}

// Erinnerung an einen MR, der seit `hours` ohne Reviewer offen ist.
function staleEvent(x, path, now) {
  const h = Math.max(1, Math.floor((now - Date.parse(x.created_at)) / 3600000));
  return {
    title: refOf("mr", x.iid) + " " + plain(x.title, 80),
    message: tx("staleMr", { age: h >= 48 ? tx("ageDays", { n: Math.floor(h / 24) }) : tx("ageHours", { n: h }), path }),
    url: safeUrl(x.web_url),
    stale: true, // für Sammelmeldung und „Erledigte entfernen“ (hat inzwischen einen Reviewer)
    at: now,
    labels: labelsOf(x.labels)
  };
}

// Einstellung mit Standard: an, ein Tag.
function staleOf(settings) {
  const st = (settings && settings.newMrs && settings.newMrs.stale) || {};
  const hours = Number(st.hours);
  return { enabled: st.enabled !== false, hours: STALE_HOURS.includes(hours) ? hours : STALE_DEFAULT };
}

function errorText(e) {
  return e.status === 401 ? tx("err401")
    : e.status === 403 ? tx("err403")
    : e.status === 429 ? tx("err429")
    : tx("errNet", { msg: e.message });
}

// ---------- Neue MRs in ausgewählten Gruppen/Projekten ----------

// Pfad wie „example-group/team“ -> Gruppe oder Projekt. null = gibt es
// nicht (oder kein Zugriff); andere Fehler gehen nach oben.
async function resolveNamespace(settings, path) {
  for (const kind of ["group", "project"]) {
    try {
      const { data } = await get(settings, (kind === "group" ? "groups/" : "projects/") + encodeURIComponent(path));
      return { kind, id: data.id };
    } catch (e) {
      if (e.status !== 404) throw e;
    }
  }
  return null;
}

function nsApi(ns, what) {
  return (ns.kind === "group" ? "groups/" : "projects/") + ns.id + "/" + what;
}

// Meldet MRs, die zum ersten Mal ohne Draft auftauchen — neu angelegt oder
// gerade auf Ready gesetzt. Drafts kommen deshalb nie in `seen`.
// Dazu einmal am Tag (ab STALE_FROM_HOUR, nicht in der Ruhezeit) die MRs, die
// seit Stunden ohne Reviewer offen liegen: die minütliche Abfrage sieht sie
// nicht, sie fragt nur nach Geändertem — und die Meldung von damals ist weg.
// resolved und state werden verändert und am Ende von pollNow() gespeichert.
async function checkNewMrs(settings, me, since, now, resolved, state, events, hush) {
  const cfg = settings.newMrs || {};
  const active = cfg.enabled ? (cfg.namespaces || []).filter((n) => n.on).map((n) => n.path) : [];
  // Ausgeschaltet heißt vergessen: beim Wiedereinschalten erst still neu einlesen.
  for (const p of Object.keys(state.base)) if (!active.includes(p)) delete state.base[p];
  const ignore = new Set((cfg.ignoreLabels || []).filter((l) => l.on).map((l) => l.name.toLowerCase()));
  const ignored = (x) => (x.labels || []).some((l) => ignore.has(String(l).toLowerCase()));
  const involved = (x) => (x.author && x.author.id === me.id) ||
    (x.reviewers || []).concat(x.assignees || []).some((u) => u.id === me.id); // kommt schon als Todo
  const stale = staleOf(settings);
  const day = new Date(now).toDateString();
  const staleDue = stale.enabled && !hush && state.staleDay !== day && new Date(now).getHours() >= STALE_FROM_HOUR;
  if (staleDue) state.staleDay = day;
  const cutoff = now - stale.hours * 3600000;
  const reminded = new Set(); // ein MR in Gruppe und Projekt: einmal

  for (const path of active) {
    if (!(path in resolved)) resolved[path] = await resolveNamespace(settings, path);
    const ns = resolved[path];
    if (!ns) continue;
    const baseline = !state.base[path]; // erster Blick: Stand merken, nichts melden
    const mrs = await pages(settings, nsApi(ns, "merge_requests"),
      baseline ? { state: "opened" } : { state: "opened", updated_after: since }, baseline ? 10 : 2);
    for (const x of mrs) {
      if (x.draft || x.work_in_progress) continue;
      if (state.seen[x.id]) { state.seen[x.id] = now; continue; }
      if (!baseline && ignored(x)) continue;
      state.seen[x.id] = now;
      if (!baseline && !involved(x) && !muted(x.author)) events.push(newMrEvent(x, path, since));
    }
    state.base[path] = true;

    if (!staleDue || baseline) continue; // gerade erst beobachtet: ab morgen
    const old = await pages(settings, nsApi(ns, "merge_requests"),
      { state: "opened", created_before: new Date(cutoff).toISOString() }, 3);
    for (const x of old) {
      if (x.draft || x.work_in_progress || (x.reviewers || []).length || reminded.has(x.id)) continue;
      // Auch ohne Änderung seit dem Stichtag: ein langer Draft, gestern auf
      // Ready gesetzt, wartet erst seit gestern. Ohne Datum: nie.
      if (!(Date.parse(x.created_at) <= cutoff) || !(Date.parse(x.updated_at) <= cutoff)) continue;
      if (ignored(x) || involved(x) || muted(x.author) || quietMrs.has(x.web_url)) continue;
      reminded.add(x.id);
      events.push(staleEvent(x, path, now));
    }
  }
  for (const [id, at] of Object.entries(state.seen)) {
    if (at < now - SEEN_DAYS * DAY) delete state.seen[id];
  }
}

async function labelSuggestions() {
  const s = await chrome.storage.local.get(["settings", "nsResolved"]);
  const cfg = (s.settings && s.settings.newMrs) || {};
  const names = new Set();
  for (const n of cfg.namespaces || []) {
    const ns = (s.nsResolved || {})[n.path];
    if (!ns) continue;
    try {
      for (const l of await pages(s.settings, nsApi(ns, "labels"), {}, 3)) names.add(l.name);
    } catch (e) {
      // Nur Vorschläge — ohne geht es auch.
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b, "en"));
}

// ---------- Abfrage ----------

// Nacheinander: Alarm und „Jetzt prüfen“ dürfen nicht gleichzeitig lesen und
// schreiben, sonst kommen Meldungen doppelt oder gehen verloren.
let ops = Promise.resolve();
function serial(fn) {
  const run = () => fn();
  ops = ops.then(run, run);
  return ops;
}

function poll() {
  return serial(pollNow);
}

async function pollNow() {
  const s = await chrome.storage.local.get(null);
  const settings = s.settings;
  lang = langOf(settings && settings.lang);
  loadIgnored(settings);
  if (!settings || !settings.url || !settings.token) return { ok: false, error: tx("noSetup") };
  const started = Date.now();
  if (s.pauseUntil && started < s.pauseUntil) return { ok: false, error: s.error };

  await setIcon("busy");
  try {
    const me = s.me || (await get(settings, "user")).data;
    const first = !s.lastPoll; // Erstabruf: Stand merken, nichts melden
    const since = new Date((first ? started : s.lastPoll) - OVERLAP_MS).toISOString();
    const sinceMs = Date.parse(since);
    const items = s.items || {};
    const events = [];

    // 1. Todos. Neu heißt: unbekannte ID. pages() liest höchstens 500 — wer
    //    mehr offen hat und eins erledigt, bekäme sonst das 501. (alte) als neu
    //    gemeldet. Nur dann zählt zusätzlich das Datum: es hängt an GitLabs Uhr.
    const known = new Set(s.todoIds || []);
    const todos = await pages(settings, "todos", { state: "pending" });
    for (const t of todos) {
      if (t.project && t.target) remember(items, t.project.id, kindOf(t.target_type), t.target.iid, started);
      const old = todos.length >= 500 && Date.parse(t.created_at) <= sinceMs; // ohne Datum zählt nur die ID
      if (!first && !known.has(t.id) && !old && !muted(t.author)) events.push(todoEvent(t));
    }

    // 2. Threads, in denen du kommentiert hast. `after` ist tagesgenau und
    //    exklusiv, deshalb großzügig zurück — über die ganze Abwesenheit, damit
    //    auch am Wochenende vom Handy kommentierte Threads mitkommen.
    //    Doppelte merkt remember().
    const after = isoDate(Math.max(started - WATCH_DAYS * DAY, first ? 0 : s.lastPoll - 2 * DAY));
    for (const e of await pages(settings, "events", { action: "commented", after }, first ? 10 : 3)) {
      const n = e.note;
      if (n) remember(items, e.project_id, kindOf(n.noteable_type), n.noteable_iid, Date.parse(e.created_at));
    }

    // 3. Was hat sich geändert?
    const changed = new Map();
    const take = (x, kind) => changed.set(keyOf(x.project_id, kind, x.iid), { x, kind });
    for (const f of ["author_id", "assignee_id", "reviewer_id"]) {
      for (const x of await pages(settings, "merge_requests", { scope: "all", [f]: me.id, updated_after: since })) take(x, "mr");
    }
    for (const f of ["author_id", "assignee_id"]) {
      for (const x of await pages(settings, "issues", { scope: "all", [f]: me.id, updated_after: since })) take(x, "issue");
    }
    const groups = {};
    for (const [k, it] of Object.entries(items)) {
      if (changed.has(k)) continue;
      // Zurückgehaltene ohne updated_after: kommt nichts mehr dazu, ändert sich der MR nicht — genau dann sind sie fällig.
      const gk = it.pid + "/" + it.kind + (it.hold ? "/hold" : "");
      const g = groups[gk] || (groups[gk] = { pid: it.pid, kind: it.kind, hold: !!it.hold, iids: [] });
      g.iids.push(it.iid);
    }
    for (const g of Object.values(groups)) {
      const path = "projects/" + g.pid + (g.kind === "mr" ? "/merge_requests" : "/issues");
      for (let i = 0; i < g.iids.length; i += IIDS_PER_CALL) {
        const iids = g.iids.slice(i, i + IIDS_PER_CALL);
        for (const x of await pages(settings, path, g.hold ? { "iids[]": iids } : { "iids[]": iids, updated_after: since })) take(x, g.kind);
      }
    }

    // 4. Neue Kommentare und Statuswechsel
    for (const [k, { x, kind }] of changed) {
      const it = items[k] || (items[k] = { pid: x.project_id, kind, iid: x.iid, touched: 0 });
      it.touched = Math.max(it.touched, Date.parse(x.updated_at) || started);
      it.title = plain(x.title, 80); // wie in den Meldungen; spart Platz im Speicher
      it.url = x.web_url;
      const from = it.state;
      it.state = x.state;
      // Draft merken, um „Draft entfernt“ am Feld zu erkennen — verlässlicher
      // als der Notiztext, der je nach GitLab-Version anders lautet.
      const wasDraft = it.draft;
      if (kind === "mr") it.draft = !!(x.draft || x.work_in_progress);
      if (first) continue;

      const changedState = from && from !== x.state;
      const stateEv = changedState ? stateEvent(x, kind, me) : null;
      const merged = changedState && x.state === "merged";

      // Neueste zuerst, weiterblättern, bis wir bei Bekanntem sind — sonst
      // fallen nach einer lauten Nacht (Pushes, Labels …) Kommentare raus.
      // shortcut: höchstens 10 Seiten (1000 Notizen) pro MR und Abfrage.
      const path = "projects/" + it.pid + (kind === "mr" ? "/merge_requests/" : "/issues/") + it.iid + "/notes";
      const notes = [];
      for (let page = 1, i = 0; page && i < 10; i++) {
        const res = await get(settings, path, { sort: "desc", order_by: "created_at", per_page: 100, page });
        notes.push(...res.data);
        const last = res.data[res.data.length - 1];
        if (!last || (it.noteId ? last.id <= it.noteId : Date.parse(last.created_at) <= sinceMs)) break;
        page = Number(res.next) || 0;
      }
      const fresh = notes.filter((n) => it.noteId ? n.id > it.noteId : Date.parse(n.created_at) > sinceMs);
      // „Erst bei Review-Anfrage“: in MRs, die du reviewst, schweigt der Autor,
      // bis er dich (erneut) um ein Review bittet — das kommt als To-do.
      // Nur kommentiert (oder Ziel eines To-dos): Antworten und Statuswechsel,
      // keine Pushes, Freigaben und Ready-Meldungen.
      const isMe = (u) => !!u && u.id === me.id;
      const involved = isMe(x.author) || isMe(x.assignee) || (x.assignees || []).some(isMe) || (x.reviewers || []).some(isMe);
      const waitForAuthor = settings.reviewRequestOnly && kind === "mr" && x.author && x.author.id !== me.id
        && (x.reviewers || []).some((r) => r.id === me.id);
      // Freigabe und Merge in derselben Abfrage: die Freigabe geht in der
      // Merge-Meldung auf („Merged by Anna · approved by Ben“).
      const comments = [];
      const system = [];
      const approvers = [];
      for (const n of fresh.sort((a, b) => a.id - b.id)) { // IDs steigen, Zeitstempel können gleich sein
        if (!relevantNote(n, me) || (waitForAuthor && n.author.id === x.author.id)) continue;
        if (merged && n.system && /^approved this merge request/i.test(n.body || "")) approvers.push(n.author.name);
        else if (!n.system) comments.push(n);
        else if (involved) system.push(n);
      }
      if (stateEv) {
        const merger = x.merge_user || x.merged_by;
        const others = [...new Set(approvers)].filter((a) => !merger || a !== merger.name);
        if (others.length) stateEv.message += tx("approvedBy", { names: others.join(", ") });
      }
      // Draft entfernt (Statuswechsel wie Merge gehen vor). Wer es war, steht
      // in der Systemnotiz; eigene und die von Bot-Nutzern werden nicht gemeldet.
      // Fehlt die Notiz und der MR ist deiner, warst es vermutlich du.
      let readyEv = null;
      if (involved && wasDraft === true && it.draft === false && !stateEv) {
        const n = fresh.find((n) => n.system && READY_NOTE_RE.test(n.body || ""));
        const actor = n ? n.author : null;
        const mine = actor ? actor.id === me.id || muted(actor) : x.author && x.author.id === me.id;
        if (!mine) {
          readyEv = {
            title: refOf("mr", x.iid) + " " + plain(x.title, 80),
            message: tx("markedReady") + (actor ? tx("by", { name: actor.name }) : ""),
            url: safeUrl(x.web_url),
            at: Date.parse(n ? n.created_at : x.updated_at)
          };
        }
      }
      // Noch Bewegung (letzter Kommentar/Push jünger als SETTLE_MS)? Dann
      // zurückhalten und noteId stehen lassen: die nächste Abfrage holt alles
      // zusammen. Statuswechsel (Merge, Close, Ready) und Freigaben gehen sofort
      // raus — eine Freigabe käme sonst nach „Bereit zum Mergen“.
      const approval = system.some((n) => /^(un)?approved this merge request/i.test(n.body || ""));
      const times = comments.concat(system).map((n) => Date.parse(n.created_at) || 0);
      if (!stateEv && !readyEv && !approval && times.length && Math.max(...times) > started - SETTLE_MS && Math.min(...times) > started - SETTLE_MAX_MS) {
        it.hold = true;
        if (!it.noteId) it.noteId = Math.min(...fresh.map((n) => n.id)) - 1; // sonst rutschen sie unter sinceMs weg
        continue;
      }
      delete it.hold;
      const ev = itemEvent(it, stateEv || readyEv, comments, system);
      if (ev && !quietMrs.has(x.web_url)) events.push(Object.assign(ev, { labels: labelsOf(x.labels) }));
      if (notes.length) it.noteId = Math.max(it.noteId || 0, ...notes.map((n) => n.id));
    }

    for (const [k, it] of Object.entries(items)) {
      if (it.touched < started - WATCH_DAYS * DAY) delete items[k];
    }

    // 5. Eigene MRs, die jetzt gemergt werden können (alle Freigaben, Pipeline
    //    grün, nichts offen). Eigene Abfrage ohne updated_after: eine fertige
    //    Pipeline ändert updated_at des MRs nicht. Solange GitLab noch rechnet
    //    (checking …), bleibt der alte Stand — sonst käme die Meldung doppelt.
    const wasReady = new Set(s.mergeReady || []);
    const mergeReady = [];
    const readyUrls = new Set(); // für den Verlauf: „Bereit zum Mergen“ nur, solange es stimmt
    for (const x of await pages(settings, "merge_requests", { scope: "all", author_id: me.id, state: "opened" }, 2)) {
      const st = x.detailed_merge_status;
      const ready = st === "mergeable" || (wasReady.has(x.id) && /^(checking|unchecked|preparing|approvals_syncing)$/.test(st || ""));
      if (!ready) continue;
      mergeReady.push(x.id);
      readyUrls.add(x.web_url);
      if (!first && s.mergeReady && !wasReady.has(x.id) && !quietMrs.has(x.web_url)) {
        events.push({ title: refOf("mr", x.iid) + " " + plain(x.title, 80), message: tx("mergeable"),
          url: safeUrl(x.web_url), todo: true, mergeable: true, labels: labelsOf(x.labels) });
      }
    }

    // 6. Neue MRs in ausgewählten Gruppen/Projekten (falls eingeschaltet)
    const nsResolved = s.nsResolved || {};
    const newMr = s.newMr || { base: {}, seen: {} };
    const hush = quietNow(settings, s.muteUntil, started);
    await checkNewMrs(settings, me, since, started, nsResolved, newMr, events, hush);

    // Erst ganz am Ende speichern: bricht die Abfrage ab, wird sie beim
    // nächsten Mal komplett wiederholt, statt Meldungen zu verlieren.
    // Verlauf im selben set wie lastPoll — stirbt der Worker dazwischen, wären die Meldungen sonst weg.
    // at: wann es in GitLab passiert ist; fehlt die Angabe oder liegt sie
    // (Uhrenversatz) in der Zukunft, der Zeitpunkt der Abfrage.
    const stamped = events.map((e, i) => Object.assign({ id: "n" + started + "-" + i, read: false }, e,
      { at: Math.min(e.at || started, started) }));
    // Ruhezeit: Meldungen landen still im Verlauf (held merkt sich, dass
    // etwas kam); danach gibt es eine Sammelmeldung über das Ungelesene.
    const update = {
      me, items, todoIds: todos.map((t) => t.id), nsResolved, newMr, mergeReady,
      lastPoll: started, error: null, pauseUntil: 0,
      held: hush && (!!s.held || stamped.length > 0)
    };
    // Eine neue Erinnerung ersetzt die von gestern zum selben MR.
    const reminded = new Set(stamped.filter((e) => e.stale).map(groupKey));
    // Ebenso raus: „Bereit zum Mergen“, wenn der MR wieder blockiert ist (Freigabe zurück, neuer Push …).
    const kept = (s.history || []).filter((e) => !(e.stale && reminded.has(groupKey(e))) && !(e.mergeable && !readyUrls.has(groupKey(e))));
    if (stamped.length || kept.length < (s.history || []).length) update.history = stamped.slice().reverse().concat(kept).slice(0, HISTORY_MAX);
    await chrome.storage.local.set(update);
    const unread = (update.history || s.history || []).filter((e) => !e.read).length;
    await notify(hush ? [] : stamped, started, !hush && s.held ? unread : 0);
    return { ok: true, me, count: events.length };
  } catch (e) {
    // Netz weg oder Server-Schluckauf kurz nach einem Erfolg: still bleiben,
    // der nächste Minuten-Alarm versucht es wieder und holt alles nach.
    const grace = Math.max(NET_GRACE_MS, 2 * intervalOf(settings) * 60000 + 30000);
    if ((!e.status || e.status >= 500) && s.lastPoll && started - s.lastPoll < grace) {
      return { ok: false, error: null, transient: true };
    }
    const error = errorText(e);
    const pauseUntil = e.status === 429 ? started + Math.max(60, e.retryAfter) * 1000 : 0;
    await chrome.storage.local.set({ error, pauseUntil });
    await updateBadge();
    return { ok: false, error };
  } finally {
    await setIcon("icon");
  }
}

// ---------- Melden ----------

// Zeigt die schon gespeicherten Meldungen an, eine Systemmeldung pro MR/Issue.
// Sie zählt alles Ungelesene dazu und ersetzt die vorige (gleiche ID).
// held: Ende der Ruhezeit, so viele Meldungen sind ungelesen (die neuen eingerechnet).
async function notify(stamped, at, held) {
  await updateBadge();
  const n = held || stamped.length;
  if (!n) return;
  const stale = stamped.filter((e) => e.stale);
  const fresh = stamped.filter((e) => !e.stale);
  const keys = [...new Set(fresh.map(groupKey))];

  // Nach dem Standby oder der Ruhezeit kommt sonst eine Lawine — dann eine Sammelmeldung.
  let shown;
  if (held || keys.length > BURST_MAX) {
    shown = [{ id: "burst-" + at, title: tx("burst", { n }),
      message: held ? tx("heldMsg") : stamped.slice(-3).map((e) => e.title).join("\n") }];
  } else {
    const { history = [] } = await chrome.storage.local.get("history"); // neueste zuerst
    shown = keys.map((k) => {
      const all = history.filter((e) => !e.read && groupKey(e) === k);
      const list = all.length ? all : fresh.filter((e) => groupKey(e) === k).reverse();
      const lines = todoFirst(list).slice(0, 2).map((e) => e.message || e.title); // wie im Popup
      if (list.length > 2) lines.push(tx("andMore", { n: list.length - 2 }));
      return { id: "g:" + k, title: list[0].title, message: lines.join("\n") };
    });
  }
  // Liegengebliebene MRs: eigene Meldung, auch neben der Ruhezeit-Sammelmeldung
  // (dort käme die Erinnerung am Morgen sonst nie an). Klick öffnet die Liste.
  if (held || keys.length <= BURST_MAX) {
    if (stale.length === 1) shown.push({ id: "g:" + groupKey(stale[0]), title: stale[0].title, message: stale[0].message });
    if (stale.length > 1) {
      shown.push({ id: "stale-" + at, title: tx("staleBurst", { n: stale.length }),
        message: stale.slice(0, 3).map((e) => e.title).join("\n") + (stale.length > 3 ? "\n" + tx("andMore", { n: stale.length - 3 }) : "") });
    }
  }
  for (const e of shown) {
    try {
      await chrome.notifications.create(e.id, {
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: e.title,
        message: e.message
      });
    } catch (err) {
      // Keine Berechtigung oder vom System blockiert — der Verlauf hat es trotzdem.
    }
  }
}

async function updateBadge() {
  const { history = [], error } = await chrome.storage.local.get(["history", "error"]);
  const unread = history.filter((e) => !e.read).length;
  await chrome.action.setBadgeText({ text: error ? "!" : unread ? String(unread) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: error ? "#dc1661" : "#F0679B" });
  await chrome.action.setBadgeTextColor({ color: "#2A1F35" });
}

// Lila Icon, solange GitLab gefragt wird; die Badge-Zahl bleibt stehen.
async function setIcon(name) {
  try {
    await chrome.action.setIcon({ path: { 16: "icons/" + name + "16.png", 48: "icons/" + name + "48.png", 128: "icons/" + name + "128.png" } });
  } catch (e) {
    // Nur Anzeige — eine Abfrage darf daran nicht scheitern.
  }
}

// Klick auf eine Meldung (System oder Popup): Ziel öffnen. Damit ist der
// ganze MR/Issue erledigt, nicht nur diese eine Meldung. Systemmeldungen
// tragen die ID der Gruppe ("g:" + Link) und öffnen die neueste Meldung.
async function openEvent(id) {
  const { history = [] } = await chrome.storage.local.get("history"); // neueste zuerst
  const hit = id.startsWith("g:") ? history.find((e) => groupKey(e) === id.slice(2))
    : history.find((e) => e.id === id);
  const url = hit ? hit.url : chrome.runtime.getURL("popup.html"); // Sammelmeldung -> Verlauf
  if (url) await chrome.tabs.create({ url });
  if (hit) await dismiss(history.filter((e) => groupKey(e) === groupKey(hit)).map((e) => e.id));
  try { await chrome.notifications.clear(id); } catch (e) { /* egal */ }
}

// Alle Meldungen mit Link in Hintergrund-Tabs öffnen: ein Tab pro MR/Issue
// (Link der neuesten Meldung dazu), älteste zuerst. Geöffnet heißt erledigt,
// wie beim Klick. Meldungen ohne Link (Sammelmeldung) bleiben stehen.
async function openAll() {
  const { history = [] } = await chrome.storage.local.get("history"); // neueste zuerst
  const urls = new Map(); // Link ohne #… -> Link
  const ids = [];
  for (const e of history) {
    if (!e.url) continue;
    ids.push(e.id);
    const base = groupKey(e);
    if (!urls.has(base)) urls.set(base, e.url);
  }
  for (const url of [...urls.values()].reverse()) await chrome.tabs.create({ url, active: false });
  if (ids.length) await dismiss(ids);
  return urls.size;
}

// Über serial(): eine laufende Abfrage schreibt den Verlauf sonst mit dem
// gerade gelöschten Eintrag zurück.
function dismiss(ids) {
  return serial(async () => {
    const { history = [] } = await chrome.storage.local.get("history");
    const drop = ids ? new Set(ids) : new Set(history.map((e) => e.id)); // ohne ids: alle
    await chrome.storage.local.set({ history: history.filter((e) => !drop.has(e.id)) });
    await updateBadge();
    // Einzel-IDs: Meldungen aus Versionen vor der Gruppierung.
    const groups = history.filter((e) => drop.has(e.id)).map((e) => "g:" + groupKey(e));
    for (const id of new Set([...drop, ...groups])) {
      try { await chrome.notifications.clear(id); } catch (e) { /* schon weg */ }
    }
  });
}

// Erledigtes aus dem Verlauf nehmen: Meldungen zu MRs/Issues, die inzwischen
// gemergt oder geschlossen sind, zu Kommentaren, deren Thread aufgelöst ist
// oder auf die du (oder dein Bot) danach geantwortet hast, und „Neuer MR“-
// Meldungen, deren MR schon einen Reviewer hat. Fragt GitLab live (der Verlauf
// kennt nur die URL): pro Projekt eine Anfrage für den Stand, pro offenem
// MR/Issue mit Kommentar-Meldung eine für die Threads. Meldungen ohne
// MR/Issue-Link bleiben stehen.
async function dismissDone() {
  const { settings, me, history = [] } = await chrome.storage.local.get(["settings", "me", "history"]);
  loadIgnored(settings);
  // Nur der Pfad zählt: GitLabs Links können einen anderen Host tragen als die eingetragene Adresse.
  const base = new URL(settings.url).pathname.replace(/\/*$/, "/");
  const keyOfEvent = (e) => {
    let p;
    try { p = new URL(e.url).pathname; } catch (err) { return null; }
    const m = p.startsWith(base) && /^(.+?)\/-\/(merge_requests|issues)\/(\d+)(?!\d)/.exec(p.slice(base.length));
    return m ? m[1] + "|" + m[2] + "|" + m[3] : null;
  };
  const groups = {}; // "pfad|art" -> iids
  for (const e of history) {
    const k = keyOfEvent(e);
    if (!k) continue;
    const [path, kind, iid] = k.split("|");
    (groups[path + "|" + kind] = groups[path + "|" + kind] || new Set()).add(iid);
  }
  const done = new Set(); // "pfad|art|iid", gemergt oder geschlossen
  const reviewed = new Set(); // "pfad|art|iid", offener MR mit Reviewer
  const answered = new Set(); // Meldungs-IDs
  await setIcon("busy");
  try {
    for (const [g, iids] of Object.entries(groups)) {
      const [path, kind] = g.split("|");
      const all = [...iids];
      for (let i = 0; i < all.length; i += IIDS_PER_CALL) {
        try {
          const list = await pages(settings, "projects/" + encodeURIComponent(path) + "/" + kind, { "iids[]": all.slice(i, i + IIDS_PER_CALL) });
          for (const x of list) {
            if (x.state !== "opened") done.add(path + "|" + kind + "|" + x.iid);
            else if ((x.reviewers || []).length) reviewed.add(path + "|" + kind + "|" + x.iid);
          }
        } catch (e) {
          if (e.status !== 404) throw e; // Projekt weg oder kein Zugriff: stehen lassen
        }
      }
    }
    // Kommentar-Meldungen zu noch offenen MRs/Issues. Gebündelte kennen alle
    // ihre Kommentare (notes), ältere und einzelne nur den aus dem Link.
    const byItem = {};
    for (const e of history) {
      const k = keyOfEvent(e);
      const m = /#note_(\d+)$/.exec(e.url || "");
      const notes = e.notes && e.notes.length ? e.notes : m ? [Number(m[1])] : [];
      if (k && notes.length && me && !done.has(k)) (byItem[k] = byItem[k] || []).push({ id: e.id, notes });
    }
    for (const [k, evs] of Object.entries(byItem)) {
      const [path, kind, iid] = k.split("|");
      let threads;
      try {
        threads = await pages(settings, "projects/" + encodeURIComponent(path) + "/" + kind + "/" + iid + "/discussions");
      } catch (e) {
        if (e.status !== 404) throw e;
        continue;
      }
      const isAnswered = (id) => {
        const thread = threads.find((d) => d.notes.some((n) => n.id === id));
        const n = thread && thread.notes.find((x) => x.id === id);
        if (!n || n.system) return false; // Commits, Freigaben … beantwortet man nicht
        const resolvable = thread.notes.filter((x) => x.resolvable);
        if (resolvable.length && resolvable.every((x) => x.resolved)) return true;
        // Einzelkommentar ohne Thread: jede spätere Antwort von dir im MR zählt.
        const scope = thread.individual_note ? threads.flatMap((d) => d.notes) : thread.notes;
        return scope.some((x) => !x.system && x.author && (x.author.id === me.id || muted(x.author)) && x.id > id);
      };
      // Gebündelt: erst weg, wenn jeder Kommentar darin erledigt ist.
      for (const ev of evs) if (ev.notes.every(isAnswered)) answered.add(ev.id);
    }
  } finally {
    await setIcon("icon");
  }
  // Meldungen von vor 0.5.0 kennen newMr nicht: dann am Text erkennen, in jeder Sprache.
  const isNewMr = (e) => e.newMr || Object.values(I18N).some((d) => (e.message || "").startsWith(d.newMr.split("{")[0]));
  const ids = history.filter((e) => done.has(keyOfEvent(e)) || answered.has(e.id) ||
    ((isNewMr(e) || e.stale) && reviewed.has(keyOfEvent(e)))).map((e) => e.id);
  if (ids.length) await dismiss(ids);
  return ids;
}

// ids: was das Popup gezeigt hat — eine währenddessen eingetroffene Meldung bleibt ungelesen.
function markRead(ids) {
  return serial(async () => {
    const { history = [] } = await chrome.storage.local.get("history");
    const seen = ids ? new Set(ids) : null;
    for (const e of history) if (!seen || seen.has(e.id)) e.read = true;
    await chrome.storage.local.set({ history });
    await updateBadge();
  });
}

function cleanList(list, key) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map((x) => ({ [key]: String(x[key] || "").trim(), on: x.on !== false }))
    .filter((x) => x[key] && !seen.has(x[key]) && seen.add(x[key]));
}

function mutedList(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter((m) => m && safeUrl(m.url) && !seen.has(m.url) && seen.add(m.url))
    .map((m) => ({ url: m.url, title: plain(m.title || m.url, 80), on: m.on !== false }));
}

// Speichern. Der Polling-Stand wird nur verworfen, wenn sich Instanz oder
// Konto ändern — ein neuer Token fürs selbe Konto (abgelaufen über Nacht)
// oder geänderte MR-Optionen dürfen nichts verlieren.
async function saveSettings(input) {
  const { settings: old = {}, me: oldMe } = await chrome.storage.local.get(["settings", "me"]);
  const nm = input.newMrs || old.newMrs || {};
  const q = input.quiet || old.quiet || {};
  const url = String(input.url || "").trim().replace(/\/+$/, "");
  const settings = {
    url,
    // Alter Token nur für dieselbe Adresse — sonst ginge er an einen fremden (vertippten) Server.
    token: String(input.token || "").trim() || (old.url === url && old.token) || "",
    interval: intervalOf({ interval: input.interval != null ? input.interval : old.interval }),
    lang: ["auto", "en", "de"].includes(input.lang) ? input.lang : old.lang || "auto",
    quiet: {
      enabled: !!q.enabled, weekend: !!q.weekend,
      from: /^\d\d:\d\d$/.test(q.from) ? q.from : "19:00",
      to: /^\d\d:\d\d$/.test(q.to) ? q.to : "08:00"
    },
    reviewRequestOnly: input.reviewRequestOnly != null ? !!input.reviewRequestOnly : !!old.reviewRequestOnly,
    // Die Einstellungsseite kennt nur, was sie geladen hat (mutedSeen): inzwischen
    // im Popup stummgeschaltete MRs bleiben, statt beim Speichern zu verschwinden.
    mutedMrs: mutedList(input.mutedMrs
      ? input.mutedMrs.concat((old.mutedMrs || []).filter((m) => !(input.mutedSeen || []).includes(m.url)))
      : old.mutedMrs),
    importantLabels: cleanList(input.importantLabels || old.importantLabels, "name"),
    ignoreUsers: cleanList((input.ignoreUsers || old.ignoreUsers || []).map((u) => ({ name: String(u.name || "").replace(/^@/, "").toLowerCase(), on: u.on })), "name"),
    newMrs: {
      enabled: !!nm.enabled,
      namespaces: cleanList(nm.namespaces, "path"),
      ignoreLabels: cleanList(nm.ignoreLabels, "name"),
      stale: staleOf({ newMrs: nm })
    }
  };

  let user = null;
  const nsResolved = {};
  try {
    user = (await get(settings, "user")).data;
    for (const n of settings.newMrs.namespaces) nsResolved[n.path] = await resolveNamespace(settings, n.path);
  } catch (e) {
    // Fehler zeigt gleich die Abfrage an; ungeprüfte Pfade löst sie später auf.
  }
  const sameAccount = old.url === settings.url && (!user || (oldMe && oldMe.id === user.id));

  await serial(() => chrome.storage.local.set(Object.assign(
    { settings, nsResolved, error: null, pauseUntil: 0 },
    sameAccount ? {} : { me: null, items: {}, todoIds: [], lastPoll: null, newMr: { base: {}, seen: {} } }
  )));
  await armAlarm(settings);
  return Object.assign(await poll(), { nsResolved });
}

// ---------- Verdrahtung ----------

// Nur Werte aus INTERVALS; alles andere (alt, kaputt, fehlt) -> Standard.
function intervalOf(settings) {
  const n = Number(settings && settings.interval);
  return INTERVALS.includes(n) ? n : DEFAULT_INTERVAL;
}

// Ruhezeit nach der Uhr dieses Rechners: „1 Std. stumm“ aus dem Popup,
// das Zeitfenster aus den Einstellungen (darf über Mitternacht gehen) und
// wahlweise das ganze Wochenende.
function quietNow(settings, muteUntil, now) {
  if (muteUntil && now < muteUntil) return true;
  const q = settings && settings.quiet;
  if (!q || !q.enabled) return false;
  const d = new Date(now);
  if (q.weekend && (d.getDay() === 0 || d.getDay() === 6)) return true;
  const [from, to] = [q.from, q.to].map((s) => /^(\d\d):(\d\d)$/.exec(s || "")).map((m) => m && m[1] * 60 + Number(m[2]));
  if (from == null || to == null || from === to) return false;
  const min = d.getHours() * 60 + d.getMinutes();
  return from < to ? min >= from && min < to : min >= from || min < to;
}

// create() ersetzt einen bestehenden Alarm gleichen Namens — neuer Takt gilt sofort.
async function armAlarm(settings) {
  await chrome.alarms.create(POLL, { periodInMinutes: intervalOf(settings) });
}

async function start() {
  const { settings } = await chrome.storage.local.get("settings");
  await armAlarm(settings);
  await poll();
}

chrome.runtime.onInstalled.addListener(async () => {
  const { settings } = await chrome.storage.local.get("settings");
  if (!settings) {
    await chrome.storage.local.set({ settings: { url: "", token: "" } });
    chrome.runtime.openOptionsPage();
  }
  await start();
});

chrome.runtime.onStartup.addListener(start);

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === POLL) poll();
});

chrome.notifications.onClicked.addListener(openEvent);

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === "status") {
      const s = await chrome.storage.local.get(["settings", "me", "lastPoll", "error", "history", "nsResolved", "muteUntil", "todoIds"]);
      const settings = s.settings || { url: "", token: "" };
      sendResponse({
        url: settings.url,
        hasToken: !!settings.token, // der Token selbst verlässt den Service Worker nicht
        interval: intervalOf(settings), intervals: INTERVALS,
        langSetting: settings.lang || "auto", lang: langOf(settings.lang),
        newMrs: Object.assign({ enabled: false, namespaces: [], ignoreLabels: [] }, settings.newMrs, { stale: staleOf(settings) }),
        staleHours: STALE_HOURS,
        ignoreUsers: settings.ignoreUsers || [],
        reviewRequestOnly: !!settings.reviewRequestOnly,
        mutedMrs: settings.mutedMrs || [],
        todoCount: (s.todoIds || []).length,
        importantLabels: settings.importantLabels || [],
        quiet: settings.quiet || { enabled: false, from: "19:00", to: "08:00", weekend: false },
        muteUntil: s.muteUntil > Date.now() ? s.muteUntil : 0,
        quietNow: quietNow(settings, s.muteUntil, Date.now()),
        nsResolved: s.nsResolved || {},
        me: s.me, lastPoll: s.lastPoll, error: s.error, history: s.history || []
      });
    } else if (msg.type === "labels") {
      sendResponse(await labelSuggestions());
    } else if (msg.type === "pollNow") {
      sendResponse(await poll());
    } else if (msg.type === "markRead") {
      await markRead(msg.ids || null);
      sendResponse({ ok: true });
    } else if (msg.type === "open") {
      await openEvent(msg.id);
      sendResponse({ ok: true });
    } else if (msg.type === "dismiss") {
      await dismiss(msg.ids || null); // null = alle
      sendResponse({ ok: true });
    } else if (msg.type === "muteMr") {
      // Einen MR stummschalten; aufheben in den Einstellungen.
      await serial(async () => {
        const { settings } = await chrome.storage.local.get("settings");
        // Neu vorn: mutedList() behält den ersten — sonst gewänne ein abgehakter alter Eintrag.
        settings.mutedMrs = mutedList([{ url: msg.url, title: msg.title }].concat(settings.mutedMrs || []));
        await chrome.storage.local.set({ settings });
      });
      sendResponse({ ok: true });
    } else if (msg.type === "mute") {
      // Eigener Schlüssel, den pollNow() nicht schreibt — braucht kein serial().
      await chrome.storage.local.set({ muteUntil: msg.minutes ? Date.now() + msg.minutes * 60000 : 0 });
      sendResponse({ ok: true });
    } else if (msg.type === "openAll") {
      sendResponse({ ok: true, tabs: await openAll() });
    } else if (msg.type === "dismissDone") {
      try {
        sendResponse({ ok: true, ids: await dismissDone() });
      } catch (e) {
        sendResponse({ ok: false, error: errorText(e) });
      }
    } else if (msg.type === "save") {
      sendResponse(await saveSettings(msg.settings));
    }
  })();
  return true; // async sendResponse
});
