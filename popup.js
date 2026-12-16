// GitLab Real Notify – Popup: Verlauf der letzten Meldungen.
// Beim Öffnen gilt alles als gelesen; hervorgehoben bleibt es bis zum
// nächsten Öffnen, damit man sieht, was neu war. Ein Klick öffnet das Ziel
// und nimmt die Meldung aus dem Verlauf, × nimmt sie nur raus.

let L = "en"; // Sprache, kommt mit dem Status vom Service Worker
let shownIds = []; // was gerade angezeigt wird — nur das gilt als gelesen bzw. wird geleert
const t = (key, vars) => tr(L, key, vars);

function ago(ms) {
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return t("justNow");
  if (min < 60) return t("minAgo", { n: min });
  const h = Math.round(min / 60);
  if (h < 24) return t("hAgo", { n: h });
  // Kurz („12.11., 12:32“), damit in der Zeile Platz für Labels bleibt.
  return new Date(ms).toLocaleString(L, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function clock(ms) {
  return new Date(ms).toLocaleTimeString(L, { hour: "2-digit", minute: "2-digit" });
}

// Labels, die nicht mehr in die Zeile passen, umbrechen in die abgeschnittene
// zweite Zeile. Die nehmen wir raus und zeigen stattdessen „+N“ — passt das
// selbst nicht mehr, muss noch ein Label davor weichen.
function fitLabels(row) {
  const top = row.getBoundingClientRect().top + 4;
  const wraps = (c) => c.getBoundingClientRect().top > top;
  const worth = (c) => (/^\+\d+$/.test(c.textContent) ? Number(c.textContent.slice(1)) : 1);
  let hidden = 0;
  let hotHidden = false; // steckt ein wichtiges Label im „+N“, wird es selbst hervorgehoben
  const drop = (c) => { hidden += worth(c); hotHidden = hotHidden || c.classList.contains("hot"); c.remove(); };
  for (const c of row.querySelectorAll(".label")) if (wraps(c)) drop(c);
  if (!hidden) return;
  const plus = document.createElement("span");
  row.appendChild(plus);
  for (;;) {
    plus.textContent = "+" + hidden;
    plus.className = "label" + (hotHidden ? " hot" : "");
    const chips = row.querySelectorAll(".label");
    if (!wraps(plus) || chips.length < 2) break;
    drop(chips[chips.length - 2]);
  }
  plus.title = row.closest("a").title.split("\n").pop(); // alle Labels
}

// Sofort aus der Liste nehmen, nicht erst auf den Service Worker warten.
function drop(li) {
  li.remove();
  const empty = !document.querySelector("#list > li");
  document.getElementById("empty").hidden = !empty;
  document.getElementById("tools").hidden = empty;
}

function openOptions(ev) {
  ev.preventDefault();
  chrome.runtime.openOptionsPage();
}

function render(status) {
  L = status.lang || "en";
  applyI18n(L);
  const err = document.getElementById("error");
  const text = status.error || (status.hasToken ? "" : t("noToken"));
  err.textContent = text ? text + " " : "";
  err.hidden = !text;
  if (text) {
    const go = document.createElement("button");
    go.type = "button";
    go.className = "link";
    go.textContent = t("openSettings");
    go.addEventListener("click", openOptions);
    err.appendChild(go);
  }
  // Ohne Token gibt es nichts zu prüfen — und „Noch nichts Neues“ wäre gelogen.
  document.getElementById("check").disabled = !status.hasToken;

  // Glocke: manuell stumm -> Klick hebt auf; sonst Klick = 1 Stunde stumm.
  const mute = document.getElementById("mute");
  const label = status.muteUntil ? t("mutedUntil", { time: clock(status.muteUntil) })
    : status.quietNow ? t("quietActive") : t("mute");
  mute.classList.toggle("quiet", !!status.quietNow);
  mute.setAttribute("aria-pressed", String(!!status.muteUntil));
  mute.title = label;
  mute.setAttribute("aria-label", label);
  mute.hidden = !status.hasToken;

  // Sprung zur MR-Übersicht in GitLab (zugewiesen, Review, eigene).
  const mrLink = document.getElementById("mrLink");
  const base = /^https:\/\//i.test(status.url || "") ? status.url : null;
  mrLink.hidden = document.getElementById("mrSep").hidden = !base;
  if (base) mrLink.href = base + "/dashboard/merge_requests";
  const todos = document.getElementById("todos");
  todos.hidden = document.getElementById("todosSep").hidden = !base || !status.todoCount;
  if (base) todos.href = base + "/dashboard/todos";
  todos.textContent = t("openTodos", { n: status.todoCount >= 500 ? "500+" : status.todoCount });

  const list = document.getElementById("list");
  list.textContent = "";
  shownIds = status.history.map((e) => e.id);
  const hot = importantMatcher(status.importantLabels); // „workflow::*“ usw.
  // Eine Zeile pro MR/Issue (Link ohne #…), wie die Systemmeldung.
  const groups = new Map();
  for (const e of status.history) { // neueste zuerst
    const k = groupKey(e);
    groups.set(k, (groups.get(k) || []).concat(e));
  }
  // Was auf dich wartet (To-do: Review-Anfrage, Erwähnung, rote Pipeline …): nach oben.
  const all = [...groups.values()];
  const waits = (g) => g.some((e) => e.todo);
  const ordered = all.filter(waits).concat(all.filter((g) => !waits(g)));
  const firstRest = ordered.find((g) => !waits(g));
  for (const g of ordered) {
    const li = document.createElement("li");
    if (waits(g)) li.className = "waits";
    if (g === firstRest && waits(ordered[0])) li.className = "rest-start"; // Linie nach dem letzten wartenden
    const ids = g.map((e) => e.id);
    const open = (e) => (ev) => {
      ev.preventDefault();
      drop(li);
      chrome.runtime.sendMessage({ type: "open", id: e.id }); // erledigt den ganzen MR
    };

    // Text und Zeit eines Ereignisses; Tooltip mit der genauen Zeit.
    const when = (e) => (e.message || e.title) + "\n" + new Date(e.at).toLocaleString(L);
    const fill = (el, e) => {
      for (const [cls, text] of [["what", e.message || e.title], ["t", ago(e.at)]]) {
        const span = document.createElement("span");
        span.className = cls;
        span.textContent = text;
        el.appendChild(span);
      }
      return el;
    };
    // Nur ein Ereignis: keine Gruppe. Titel, Text und Zeit sind ein Link
    // (ein Klick, ein Tab-Stopp), wie vor der Gruppierung.
    const solo = g.length === 1;

    const row = document.createElement("div");
    row.className = "row";
    const a = document.createElement("a");
    a.className = "event" + (solo ? " solo" : "") + (g.some((e) => !e.read) ? " unread" : "");
    a.href = g[0].url || "#";
    const labels = (g.find((e) => Array.isArray(e.labels) && e.labels.length) || { labels: [] }).labels.slice(0, 8).map(String);
    // Labels als letzte Zeile: fitLabels holt sie dort für das „+N“.
    a.title = g[0].title + (solo ? "\n" + when(g[0]) : "") + (labels.length ? "\n" + labels.join(", ") : "");
    const title = document.createElement("div");
    title.className = "title";
    title.textContent = g[0].title;
    a.appendChild(title);
    // Labels leise unter dem Titel; was nicht in die Zeile passt, wird abgeschnitten.
    // Wichtige zuerst (auch bei Meldungen von vor der Einstellung) — fitLabels kürzt von hinten.
    if (labels.length) {
      const chips = document.createElement("div");
      chips.className = "labels";
      labels.sort((x, y) => hot(y) - hot(x));
      for (const name of labels) {
        const chip = document.createElement("span");
        chip.className = "label" + (hot(name) ? " hot" : "");
        chip.textContent = chip.title = name;
        chips.appendChild(chip);
      }
      a.appendChild(chips);
    }
    if (solo) {
      const line = fill(document.createElement("div"), g[0]);
      line.className = "solo-line" + (g[0].todo ? " you" : ""); // pinke Linie: wartet auf dich
      a.appendChild(line);
    }
    a.addEventListener("click", open(g[0]));

    const x = document.createElement("button");
    x.type = "button";
    x.className = "x";
    x.textContent = "×";
    x.title = t("remove");
    x.setAttribute("aria-label", t("removeNotification", { title: g[0].title }));
    x.addEventListener("click", () => {
      // Fokus nicht ins Leere fallen lassen: nächste Zeile oder die vorige.
      const next = li.nextElementSibling || li.previousElementSibling;
      drop(li);
      if (next) next.querySelector("button.x:not(.hush)").focus(); // nicht die Glocke: Enter würde stummschalten
      chrome.runtime.sendMessage({ type: "dismiss", ids });
    });
    // Stummschalten: keine Aktivität mehr zu diesem MR/Issue (aufheben in den Einstellungen).
    const hush = document.createElement("button");
    hush.type = "button";
    hush.className = "x hush";
    hush.title = t("muteMr");
    hush.setAttribute("aria-label", t("muteMrTitle", { title: g[0].title }));
    hush.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /><path d="M4 4l16 16" /></svg>';
    hush.addEventListener("click", () => {
      const next = li.nextElementSibling || li.previousElementSibling;
      drop(li);
      if (next) next.querySelector("button.x:not(.hush)").focus(); // nicht die Glocke: Enter würde stummschalten
      chrome.runtime.sendMessage({ type: "muteMr", url: groupKey(g[0]), title: g[0].title });
      chrome.runtime.sendMessage({ type: "dismiss", ids });
    });
    if (g[0].url) row.append(a, hush, x); // ohne Link gibt es nichts zum Stummschalten
    else row.append(a, x);

    if (solo) {
      li.append(row);
      list.appendChild(li);
      if (labels.length) fitLabels(a.querySelector(".labels"));
      continue;
    }

    // Darunter höchstens zwei Ereignisse: was auf dich wartet zuerst, sonst das neueste.
    const lines = document.createElement("ol");
    lines.className = "lines";
    const shown = todoFirst(g).slice(0, 2);
    for (const e of shown) {
      const item = document.createElement("li");
      const la = document.createElement("a");
      la.className = (e.todo ? "you" : "") + (e.read ? "" : " unread");
      la.href = e.url || "#";
      la.title = when(e);
      fill(la, e);
      la.addEventListener("click", open(e));
      item.appendChild(la);
      lines.appendChild(item);
    }
    if (g.length > 2) {
      const more = document.createElement("li");
      more.className = "more";
      more.textContent = t("andMore", { n: g.length - 2 });
      lines.appendChild(more);
    }

    li.append(row, lines);
    list.appendChild(li);
    if (labels.length) fitLabels(a.querySelector(".labels")); // erst im DOM lässt sich messen
  }
  const empty = status.history.length === 0;
  document.getElementById("empty").hidden = !empty || !status.hasToken;
  document.getElementById("tools").hidden = empty;
  document.getElementById("last").textContent = status.lastPoll
    ? ago(status.lastPoll) + (status.me ? " · @" + status.me.username : "")
    : "";
}

async function refresh() {
  render(await chrome.runtime.sendMessage({ type: "status" }));
}

document.getElementById("check").addEventListener("click", async (ev) => {
  const btn = ev.currentTarget; // ev.target kann das SVG im Button sein
  btn.disabled = true;
  btn.classList.add("busy");
  await chrome.runtime.sendMessage({ type: "pollNow" });
  btn.classList.remove("busy");
  await refresh(); // setzt disabled passend zum Token zurück
});

document.getElementById("mute").addEventListener("click", async (ev) => {
  const on = ev.currentTarget.getAttribute("aria-pressed") === "true";
  await chrome.runtime.sendMessage({ type: "mute", minutes: on ? 0 : 60 });
  await refresh();
});

document.getElementById("clearAll").addEventListener("click", async () => {
  document.querySelectorAll("#list > li").forEach(drop);
  await chrome.runtime.sendMessage({ type: "dismiss", ids: shownIds });
});

// Öffnet alles in Hintergrund-Tabs; der Service Worker räumt die Liste ab.
document.getElementById("openAll").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "openAll" });
  await refresh();
});

// Fragt GitLab, was inzwischen gemergt oder geschlossen ist, und räumt das ab.
document.getElementById("clearDone").addEventListener("click", async (ev) => {
  const btn = ev.currentTarget;
  const check = document.getElementById("check"); // dreht sich mit: GitLab wird gefragt
  btn.disabled = check.disabled = true;
  check.classList.add("busy");
  const res = await chrome.runtime.sendMessage({ type: "dismissDone" });
  check.classList.remove("busy");
  await refresh(); // setzt check.disabled passend zum Token zurück
  btn.disabled = false;
  if (!res.ok) {
    const err = document.getElementById("error");
    err.textContent = res.error;
    err.hidden = false;
  }
});

document.getElementById("optionsLink").addEventListener("click", openOptions);

refresh().then(() => chrome.runtime.sendMessage({ type: "markRead", ids: shownIds }));
