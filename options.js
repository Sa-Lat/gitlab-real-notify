// GitLab Real Notify – Einstellungen
// Adresse und Token speichern, danach sofort einmal abfragen: so steht direkt
// da, ob es klappt, statt dass später lautlos nichts kommt.

const urlEl = document.getElementById("url");
const tokenEl = document.getElementById("token");
const notiz = document.getElementById("notiz");
const saveBtn = document.getElementById("save");
const mrOn = document.getElementById("mrOn");
const intervalEl = document.getElementById("interval");
const langEl = document.getElementById("lang");
const quietOn = document.getElementById("quietOn");
const quietFrom = document.getElementById("quietFrom");
const quietTo = document.getElementById("quietTo");
const quietWeekend = document.getElementById("quietWeekend");
const reviewOnly = document.getElementById("reviewOnly");
const staleOn = document.getElementById("staleOn");
const staleHoursEl = document.getElementById("staleHours");
const showStale = () => { document.getElementById("staleBox").hidden = !staleOn.checked; };
staleOn.addEventListener("change", showStale);
const showQuiet = () => { document.getElementById("quietBox").hidden = !quietOn.checked; };
quietOn.addEventListener("change", showQuiet);

let L = "en"; // angezeigte Sprache; „auto“ löst langOf() zur Browsersprache auf
const t = (key, vars) => tr(L, key, vars);

function minutes(n) {
  return n === 1 ? t("everyMinute") : t("everyN", { n });
}

let intervals = [];
let staleHours = [];
// „Ohne Reviewer seit …“: Stunden, ein Tag, Tage, eine Woche. Mehrzahl wie im Text der Erinnerung.
function staleLabel(h) {
  return h === 168 ? t("afterWeek") : h === 24 ? t("afterDay") : h % 24 ? t("ageHours", { n: h }) : t("ageDays", { n: h / 24 });
}
let hasToken = false;
let savedUrl = ""; // gespeicherte Adresse — deren Freigabe fällt beim Wechsel weg
// Alle Texte der Seite in L neu setzen — beim Laden und sofort beim Umstellen.
function relabel() {
  applyI18n(L);
  const keep = intervalEl.value;
  intervalEl.textContent = "";
  for (const n of intervals) {
    const o = document.createElement("option");
    o.value = String(n);
    o.textContent = minutes(n);
    intervalEl.appendChild(o);
  }
  if (keep) intervalEl.value = keep;
  const keepStale = staleHoursEl.value;
  staleHoursEl.textContent = "";
  for (const h of staleHours) {
    const o = document.createElement("option");
    o.value = String(h);
    o.textContent = staleLabel(h);
    staleHoursEl.appendChild(o);
  }
  if (keepStale) staleHoursEl.value = keepStale;
  tokenEl.placeholder = hasToken ? t("tokenSaved") : "glpat-…";
  renderMr();
}

// Neue MRs: Listen mit an/aus pro Eintrag. Gespeichert wird mit „Speichern & prüfen“.
let namespaces = [];   // [{ path, on }]
let ignoreLabels = []; // [{ name, on }]
let ignoreUsers = [];  // [{ name, on }], Benutzername ohne @
let mutedMrs = [];     // [{ url, title, on }], im Popup stummgeschaltet
let mutedSeen = [];    // URLs beim Laden; was danach im Popup dazukam, bleibt beim Speichern
let importantLabels = []; // [{ name, on }], im Popup hervorgehoben
let resolved = {};     // path -> { kind, id } | null (nicht gefunden)

function cleanUrl(s) {
  const u = s.trim().replace(/\/+$/, "");
  return /^https:\/\/[^/\s]+/i.test(u) ? u : null;
}

// „https://gitlab.example.com/example-group/team/-/merge_requests“ -> „example-group/team“
function cleanPath(s) {
  return s.trim()
    .replace(/^https?:\/\/[^/]+/i, "")
    .replace(/\/-\/.*$/, "")
    .replace(/^\/+|\/+$/g, "");
}

function setTokenLink() {
  const base = cleanUrl(urlEl.value);
  document.getElementById("tokenLinkWrap").hidden = !base; // ohne Adresse kein Ziel
  if (base) {
    document.getElementById("tokenLink").href =
      base + "/-/user_settings/personal_access_tokens?name=GitLab%20Real%20Notify&scopes=read_api";
  }
}

function say(text, ok) {
  notiz.textContent = text;
  notiz.classList.toggle("ok", !!ok);
  notiz.hidden = false;
}

// Änderungen gelten erst nach „Speichern & prüfen“ — das soll man sehen.
let loaded = false;
function markDirty() {
  if (loaded && !saveBtn.disabled) say(t("notSaved"));
}

// Eine Zeilenliste: Häkchen schaltet an/aus, × entfernt. tagOf liefert den
// Status rechts (oder nichts).
function renderRows(listEl, items, key, tagOf) {
  listEl.textContent = "";
  items.forEach((item, i) => {
    const li = document.createElement("li");
    li.classList.toggle("off", !item.on);
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = item.on;
    box.addEventListener("change", () => { item.on = box.checked; li.classList.toggle("off", !item.on); });
    const name = document.createElement("span");
    name.textContent = item[key];
    label.append(box, name);
    li.appendChild(label);

    const tag = tagOf && tagOf(item);
    if (tag) {
      const t = document.createElement("span");
      t.className = "tag" + (tag.bad ? " bad" : "");
      t.textContent = tag.text;
      li.appendChild(t);
    }

    const x = document.createElement("button");
    x.type = "button";
    x.className = "x";
    x.textContent = "×";
    x.title = t("remove");
    x.setAttribute("aria-label", t("removeItem", { name: item[key] }));
    x.addEventListener("click", () => {
      items.splice(i, 1);
      markDirty();
      renderRows(listEl, items, key, tagOf);
      // Fokus nicht ins Leere fallen lassen: nächste Zeile, sonst das Eingabefeld.
      const rest = listEl.querySelectorAll("button.x");
      const next = rest[Math.min(i, rest.length - 1)] || listEl.parentElement.querySelector(".add input");
      if (next) next.focus(); // Stummgeschaltete MRs haben kein Eingabefeld
    });
    li.appendChild(x);
    listEl.appendChild(li);
  });
}

function nsTag(n) {
  if (!(n.path in resolved)) return null; // noch nicht geprüft
  const r = resolved[n.path];
  return r ? { text: r.kind === "group" ? t("group") : t("project") } : { text: t("notFound"), bad: true };
}

function renderMr() {
  document.getElementById("mrBox").hidden = !mrOn.checked;
  renderRows(document.getElementById("nsList"), namespaces, "path", nsTag);
  renderRows(document.getElementById("lblList"), ignoreLabels, "name");
  renderRows(document.getElementById("userList"), ignoreUsers, "name");
  renderRows(document.getElementById("mutedList"), mutedMrs, "title");
  renderRows(document.getElementById("hotList"), importantLabels, "name");
}

function wireAdd(inputId, buttonId, add) {
  const input = document.getElementById(inputId);
  const go = () => {
    if (add(input.value)) { input.value = ""; renderMr(); markDirty(); }
    input.focus();
  };
  document.getElementById(buttonId).addEventListener("click", go);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } });
}

// Liefern true, wenn das Feld danach leer sein darf (übernommen oder schon da).
function addNs(raw) {
  const path = cleanPath(raw);
  if (path && !namespaces.some((n) => n.path === path)) namespaces.push({ path, on: true });
  return !!path;
}

function addLabelTo(list) {
  return (raw) => {
    const name = raw.trim();
    if (name && !list().some((l) => l.name.toLowerCase() === name.toLowerCase())) list().push({ name, on: true });
    return !!name;
  };
}
const addLabel = addLabelTo(() => ignoreLabels);
const addHot = addLabelTo(() => importantLabels);

// „@claude-bot“ oder Profil-Link -> „claude-bot“
function addUser(raw) {
  const name = raw.trim().replace(/^https?:\/\/[^/]+\//i, "").replace(/^@/, "").replace(/\/+$/, "");
  if (name && !ignoreUsers.some((u) => u.name.toLowerCase() === name.toLowerCase())) ignoreUsers.push({ name, on: true });
  return !!name;
}

wireAdd("nsInput", "nsAdd", addNs);
wireAdd("userInput", "userAdd", addUser);
wireAdd("hotInput", "hotAdd", addHot);
wireAdd("lblInput", "lblAdd", addLabel);

mrOn.addEventListener("change", renderMr);

async function loadLabels() {
  const names = await chrome.runtime.sendMessage({ type: "labels" });
  const list = document.getElementById("lblSuggest");
  list.textContent = "";
  for (const n of names || []) {
    const o = document.createElement("option");
    o.value = n;
    list.appendChild(o);
  }
}

async function load() {
  const status = await chrome.runtime.sendMessage({ type: "status" });
  urlEl.value = savedUrl = status.url;
  hasToken = status.hasToken;
  setTokenLink();
  intervals = status.intervals;
  intervalEl.value = "";
  langEl.value = status.langSetting;
  L = status.lang;
  mrOn.checked = !!status.newMrs.enabled;
  quietOn.checked = !!status.quiet.enabled;
  quietFrom.value = status.quiet.from;
  quietTo.value = status.quiet.to;
  quietWeekend.checked = !!status.quiet.weekend;
  reviewOnly.checked = !!status.reviewRequestOnly;
  showQuiet();
  staleHours = status.staleHours;
  staleOn.checked = !!status.newMrs.stale.enabled;
  showStale();
  namespaces = status.newMrs.namespaces.map((n) => Object.assign({}, n));
  ignoreLabels = status.newMrs.ignoreLabels.map((l) => Object.assign({}, l));
  ignoreUsers = (status.ignoreUsers || []).map((u) => Object.assign({}, u));
  mutedMrs = (status.mutedMrs || []).map((m) => Object.assign({}, m));
  mutedSeen = mutedMrs.map((m) => m.url);
  document.getElementById("mutedBox").hidden = !mutedMrs.length;
  importantLabels = (status.importantLabels || []).map((l) => Object.assign({}, l));
  resolved = status.nsResolved;
  relabel();
  intervalEl.value = String(status.interval);
  staleHoursEl.value = String(status.newMrs.stale.hours);
  if (status.me) say(t("connectedAs", { user: status.me.username }), true);
  else if (status.error) say(status.error);
  loadLabels();
  loaded = true;
}

urlEl.addEventListener("input", setTokenLink);
// Sprache gleich in der Seite zeigen; gespeichert wird sie wie alles andere.
langEl.addEventListener("change", () => {
  L = langOf(langEl.value);
  relabel();
});
// Tippen in die Hinzufügen-Felder zählt nicht — das wird erst mit „Hinzufügen“ eine Änderung.
document.querySelector("main").addEventListener("input", (e) => {
  if (!e.target.closest(".add")) markDirty();
});
document.querySelector("main").addEventListener("change", (e) => {
  if (!e.target.closest(".add")) markDirty();
});

saveBtn.addEventListener("click", async () => {
  const url = cleanUrl(urlEl.value);
  if (!url) {
    say(t("urlInvalid"));
    return;
  }
  // Zugriff auf die Instanz gibt es nur per Freigabe — die muss als Erstes
  // im Klick passieren, vor jedem await.
  const granted = await chrome.permissions.request({ origins: [url + "/*"] });
  if (!granted) {
    say(t("noAccess", { url }));
    return;
  }

  // Noch Getipptes, aber nicht Hinzugefügtes nicht verlieren.
  for (const [id, add] of [["nsInput", addNs], ["lblInput", addLabel], ["userInput", addUser], ["hotInput", addHot]]) {
    const input = document.getElementById(id);
    if (add(input.value)) input.value = "";
  }

  saveBtn.disabled = true;
  say(t("checking"), true);
  const res = await chrome.runtime.sendMessage({
    type: "save",
    settings: { url, token: tokenEl.value, interval: Number(intervalEl.value), lang: langEl.value, ignoreUsers, importantLabels, mutedMrs, mutedSeen,
      reviewRequestOnly: reviewOnly.checked,
      quiet: { enabled: quietOn.checked, from: quietFrom.value, to: quietTo.value, weekend: quietWeekend.checked },
      newMrs: { enabled: mrOn.checked, namespaces, ignoreLabels,
        stale: { enabled: staleOn.checked, hours: Number(staleHoursEl.value) } } }
  });
  saveBtn.disabled = false;
  tokenEl.value = "";
  resolved = (res && res.nsResolved) || {};
  renderMr();
  // Gespeichert ist die neue Adresse auch bei Fehler — Zugriff auf die alte
  // braucht es nicht mehr. Nur bei anderem Origin: Freigaben gelten pro Host,
  // sonst fiele auch die neue weg. Entzogen wird dasselbe Muster wie
  // angefragt (mit Pfad, falls GitLab unter einem Unterpfad läuft).
  const oldUrl = cleanUrl(savedUrl);
  if (oldUrl && new URL(oldUrl).origin !== new URL(url).origin) {
    try { await chrome.permissions.remove({ origins: [oldUrl + "/*"] }); } catch (e) { /* egal */ }
  }
  savedUrl = url;
  if (res && res.ok) {
    hasToken = true;
    tokenEl.placeholder = t("tokenSaved");
    const missing = namespaces.filter((n) => resolved[n.path] === null).map((n) => n.path);
    say(t("connectedNow", { user: res.me.username, interval: minutes(Number(intervalEl.value)) }) +
      (missing.length ? t("missing", { list: missing.join(", ") }) : ""), !missing.length);
    loadLabels();
  } else {
    say((res && res.error) || t("unknownError"));
  }
});

load();
