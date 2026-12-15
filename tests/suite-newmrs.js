// Neue MRs in ausgewählten Gruppen/Projekten, dazu Abwesenheit und Netzaussetzer.
// Nutzt mr() aus suite-poll.js.

const NAV = "example-group/team";

function newMrSetup(opts) {
  const o = opts || {};
  return RN.loadBackground({ state: { settings: {
    url: "https://gitlab.example.test", token: "glpat-test",
    newMrs: Object.assign({
      enabled: true,
      namespaces: [{ path: NAV, on: true }],
      ignoreLabels: [{ name: "dependencies", on: true }]
    }, o.newMrs)
  } } }).then((h) => {
    h.gl.groups.push({ id: 1, full_path: NAV });
    h.gl.projects.push(
      { id: 10, path_with_namespace: NAV + "/app" },
      { id: 30, path_with_namespace: "other/x" });
    return h;
  });
}

// MR im Projekt NAV/app; id muss eindeutig sein (GitLab-weite MR-ID).
function navMr(h, iid, extra) {
  return mr(h, iid, Object.assign({ id: 5000 + iid, labels: [], reviewers: [], assignees: [] }, extra));
}

const nsCalls = (h) => h.gl.calls.filter((c) => /^(groups|projects)\/(1|30)\/merge_requests$/.test(c.path)).length;

RN.suite("Neue MRs · Grundstand und neuer MR", async (t) => {
  const h = await newMrSetup();
  h.gl.mrs.push(navMr(h, 1, { title: "Schon da" }));
  await h.warm(); // Erstabruf: Grundstand still
  t.eq(shown(h).length, 0, "Bestehende MRs werden nicht gemeldet");
  t.ok(h.state.newMr.base[NAV], "Grundstand gemerkt");
  t.eq(h.state.nsResolved[NAV] && h.state.nsResolved[NAV].kind, "group", "Pfad als Gruppe aufgelöst");

  h.gl.mrs.push(navMr(h, 2, { title: "Login-Seite", author: h.other }));
  await h.api.poll();
  const n = shown(h);
  t.eq(n.length, 1, "Ein neuer MR gemeldet");
  t.eq(n[0] && n[0].title, "!2 Login-Seite", "Titel");
  t.eq(n[0] && n[0].message, "New MR in " + NAV + " by Anna", "Text mit Pfad und Autor");
  t.eq(h.state.history[0].url, "https://gitlab.example.test/g/p/-/merge_requests/2", "Link auf den MR");

  for (const k of Object.keys(h.notes)) delete h.notes[k];
  h.advance(60000);
  h.gl.mrs[1].updated_at = h.iso();
  await h.api.poll();
  t.eq(shown(h).length, 0, "Bei weiterer Aktivität nicht noch einmal");
  h.dispose();
});

RN.suite("Neue MRs · Draft, dann Ready", async (t) => {
  const h = await newMrSetup();
  await h.warm();
  h.gl.mrs.push(navMr(h, 3, { draft: true }));
  await h.api.poll();
  t.eq(shown(h).length, 0, "Draft wird nicht gemeldet");
  h.advance(60000);
  Object.assign(h.gl.mrs[0], { draft: false, updated_at: h.iso() });
  await h.api.poll();
  t.eq(shown(h).length, 1, "Auf Ready gesetzt: jetzt gemeldet");

  // Gestern als Draft angelegt (Pipeline testen), heute Draft entfernt
  h.gl.mrs.push(navMr(h, 4, { draft: true, created_at: h.iso(h.now() - 86400000) }));
  h.advance(60000);
  await h.api.poll();
  h.advance(60000);
  Object.assign(h.gl.mrs[1], { draft: false, updated_at: h.iso() });
  await h.api.poll();
  const ev = h.state.history[0];
  t.eq(ev.message, "Ready for review in " + NAV + " by Anna", "Älterer MR: „Bereit für Review“ statt „Neuer MR“");
  t.ok(ev.newMr === true, "zählt weiter als neuer MR (Erledigte entfernen)");
  h.dispose();
});

RN.suite("Neue MRs · Labels ignorieren", async (t) => {
  const h = await newMrSetup();
  await h.warm();
  h.gl.mrs.push(navMr(h, 4, { labels: ["Dependencies"], author: { id: 7, name: "renovate" } }));
  await h.api.poll();
  t.eq(shown(h).length, 0, "Label „dependencies“ (Groß/Klein egal) wird ignoriert");
  h.state.settings.newMrs.ignoreLabels[0].on = false;
  h.advance(60000);
  h.gl.mrs[0].updated_at = h.iso();
  await h.api.poll();
  t.eq(shown(h).length, 1, "Label abgewählt: wird gemeldet");
  h.dispose();
});

RN.suite("Neue MRs · eigene und als Reviewer nicht", async (t) => {
  const h = await newMrSetup();
  await h.warm();
  h.gl.mrs.push(navMr(h, 5, { author: h.me }), navMr(h, 6, { reviewers: [h.me] }), navMr(h, 7, { assignees: [h.me] }));
  await h.api.poll();
  t.eq(shown(h).length, 0, "Eigener, als Reviewer, als Assignee: nichts (kommt als Todo)");
  h.dispose();
});

RN.suite("Neue MRs · aus- und einschalten", async (t) => {
  {
    const h = await newMrSetup({ newMrs: { enabled: false } });
    h.gl.mrs.push(navMr(h, 1));
    await h.warm();
    h.gl.mrs.push(navMr(h, 2));
    await h.api.poll();
    t.eq(nsCalls(h), 0, "Feature aus: keine Anfrage an die Gruppe");
    t.eq(shown(h).length, 0, "und keine Meldung");
    h.state.settings.newMrs.enabled = true;
    h.advance(60000);
    await h.api.poll();
    t.eq(shown(h).length, 0, "Einschalten: erst still den Stand einlesen");
    h.gl.mrs.push(navMr(h, 3));
    h.advance(60000);
    await h.api.poll();
    t.eq(shown(h).length, 1, "danach neue MRs melden");
    h.dispose();
  }
  {
    const h = await newMrSetup({ newMrs: { namespaces: [{ path: NAV, on: false }] } });
    await h.warm();
    h.gl.mrs.push(navMr(h, 2));
    await h.api.poll();
    t.eq(nsCalls(h), 0, "Namespace abgewählt: keine Anfrage");
    t.eq(shown(h).length, 0, "und keine Meldung");
    h.dispose();
  }
});

RN.suite("Neue MRs · Projekte, Tippfehler, fremde Projekte", async (t) => {
  const h = await newMrSetup({ newMrs: { namespaces: [
    { path: "other/x", on: true }, { path: "gibt/es/nicht", on: true }] } });
  await h.warm();
  t.eq(h.state.nsResolved["other/x"] && h.state.nsResolved["other/x"].kind, "project", "Projekt-Pfad aufgelöst");
  t.eq(h.state.nsResolved["gibt/es/nicht"], null, "Unbekannter Pfad: null, kein Abbruch");
  t.eq(h.state.error, null, "Abfrage lief trotzdem durch");
  h.gl.mrs.push(mr(h, 8, { id: 8008, project_id: 30, labels: [] }), navMr(h, 9));
  await h.api.poll();
  const n = shown(h);
  t.eq(n.length, 1, "Nur der MR im ausgewählten Projekt");
  t.eq(n[0] && n[0].message, "New MR in other/x by Anna", "aus other/x");
  h.dispose();
});

RN.suite("Speichern behält den Stand", async (t) => {
  const h = await newMrSetup();
  await h.warm();
  const lastPoll = h.state.lastPoll;
  const res = await h.api.saveSettings({ url: "https://gitlab.example.test", token: "",
    newMrs: { enabled: true, namespaces: [{ path: NAV, on: true }, { path: " " + NAV + " ", on: true }], ignoreLabels: [] } });
  t.ok(res.ok, "Speichern ok", res.error);
  t.eq(h.state.lastPoll, h.now(), "Gleiche Adresse, gleiches Konto: weiter mit Stand (kein Erstabruf)");
  t.ok(h.state.lastPoll !== null && lastPoll !== null, "lastPoll nicht zurückgesetzt");
  t.eq(h.state.settings.token, "glpat-test", "Leeres Token-Feld behält den Token");
  t.eq(h.state.settings.newMrs.namespaces.length, 1, "Doppelte Pfade zusammengefasst");
  t.eq(res.nsResolved[NAV] && res.nsResolved[NAV].kind, "group", "Antwort enthält den Status je Pfad");

  h.gl.me = { id: 99, username: "jemand", name: "Jemand" };
  h.advance(60000);
  await h.api.saveSettings({ url: "https://gitlab.example.test", token: "glpat-anderer" });
  t.eq(h.state.me.id, 99, "Anderes Konto: neu angemeldet");
  t.eq(Object.keys(h.state.newMr.seen).length, 0, "und alter Stand verworfen");
  t.eq(h.state.settings.newMrs.namespaces.length, 1, "MR-Optionen bleiben beim Token-Wechsel erhalten");
  h.dispose();
});

RN.suite("Label-Vorschläge", async (t) => {
  const h = await newMrSetup();
  h.gl.labels["group:1"] = ["dependencies", "Bug", "backend"];
  await h.warm();
  const names = await h.api.labelSuggestions();
  t.eq(names.join(), "backend,Bug,dependencies", "Labels der Gruppe, sortiert");
  h.dispose();
});

RN.suite("Abwesenheit", async (t) => {
  const h = await newMrSetup();
  await h.warm();
  h.advance(3 * 86400000); // Freitagabend -> Montagmorgen
  h.gl.mrs.push(navMr(h, 11), navMr(h, 12));
  commentedOn(h, 13);
  const before = h.gl.calls.length;
  await h.api.poll();
  const ev = h.gl.calls.slice(before).find((c) => c.path === "events");
  t.eq(ev && ev.query.get("after"), new Date(RN.START - 2 * 86400000).toISOString().slice(0, 10),
    "Events reichen bis 2 Tage vor die letzte Abfrage zurück");
  t.ok(!!h.state.items["mr:10:13"], "Am Wochenende kommentierter Thread wird beobachtet");
  t.eq(shown(h).length, 2, "MRs vom Wochenende werden nachgemeldet");

  h.state.history = [];
  for (let i = 0; i < 210; i++) h.state.history.push({ id: "x" + i, title: "x" + i, message: "", url: null, at: 1, read: true });
  h.gl.todos.push({ id: 4711, action_name: "assigned", target_type: "Issue",
    target: { iid: 99, title: "Neu" }, project: { id: 11 }, author: h.other });
  h.advance(60000);
  await h.api.poll();
  t.eq(h.state.history.length, 200, "Verlauf hält 200 Einträge");
  t.eq(h.state.history[0].title.includes("Neu"), true, "Neueste vorn, älteste fallen raus");
  h.dispose();
});

RN.suite("Sprache", async (t) => {
  const h = await newMrSetup();
  t.eq(h.api.langOf("de"), "de", "Deutsch gewählt");
  t.eq(h.api.langOf("en"), "en", "Englisch gewählt");
  t.eq(h.api.langOf("fr"), h.api.langOf("auto"), "Unbekannt -> wie auto");
  t.eq(h.api.tr("de", "comments", { n: 3 }), "3 neue Kommentare", "Platzhalter ersetzt");
  t.eq(h.api.tr("de", "gibtsnicht"), "gibtsnicht", "Fehlender Schlüssel -> Schlüssel statt leer");

  h.state.settings.lang = "de";
  await h.warm();
  h.gl.mrs.push(navMr(h, 30));
  h.gl.todos.push({ id: 77, action_name: "review_requested", target_type: "MergeRequest",
    target: { iid: 31, title: "Feature" }, project: { id: 10 }, author: h.other });
  await h.api.poll();
  const msgs = shown(h).map((n) => n.message);
  t.ok(msgs.includes("Neuer MR in " + NAV + " von Anna"), "Neue MRs auf Deutsch", msgs);
  t.ok(msgs.includes("Anna bittet um dein Review"), "Todos auf Deutsch", msgs);

  await h.api.saveSettings({ url: "https://gitlab.example.test", token: "", lang: "de" });
  t.eq(h.state.settings.lang, "de", "Speichern übernimmt die Sprache");
  await h.api.saveSettings({ url: "https://gitlab.example.test", token: "", lang: "xx" });
  t.eq(h.state.settings.lang, "de", "Unsinniger Wert ändert nichts");
  h.gl.fail = { status: 401 };
  h.advance(60000);
  await h.api.poll();
  t.ok(/Token ungültig/.test(h.state.error || ""), "Fehler auf Deutsch", h.state.error);
  h.dispose();
});

RN.suite("Abfrage-Takt", async (t) => {
  const h = await newMrSetup();
  const i = h.api.intervalOf;
  t.eq(i({}), 1, "Ohne Einstellung: jede Minute");
  t.eq(i({ interval: 5 }), 5, "Erlaubter Wert bleibt");
  t.eq(i({ interval: "10" }), 10, "Zahl als Text geht auch");
  t.eq(i({ interval: 3 }), 1, "Nicht vorgesehener Wert -> Standard");
  t.eq(i({ interval: 0.1 }), 1, "Zu schnell -> Standard");

  h.state.settings.interval = 5;
  await h.api.start();
  t.eq(h.alarms.poll && h.alarms.poll.periodInMinutes, 5, "Start stellt den Alarm auf den gespeicherten Takt");

  await h.api.saveSettings({ url: "https://gitlab.example.test", token: "", interval: 10 });
  t.eq(h.state.settings.interval, 10, "Speichern übernimmt den Takt");
  t.eq(h.alarms.poll.periodInMinutes, 10, "und stellt den Alarm sofort um");
  await h.api.saveSettings({ url: "https://gitlab.example.test", token: "" });
  t.eq(h.state.settings.interval, 10, "Ohne Angabe bleibt der Takt");

  // Bei 10 Minuten sind 15 Minuten ohne Antwort noch kein Fehler.
  h.gl.fail = { network: true };
  h.advance(15 * 60000);
  await h.api.poll();
  t.eq(h.state.error, null, "Langsamer Takt: Aussetzer bleibt länger still");
  h.advance(10 * 60000);
  await h.api.poll();
  t.ok(/unreachable/.test(h.state.error || ""), "Nach zwei verpassten Abfragen: Fehler", h.state.error);
  h.dispose();
});

RN.suite("Netzaussetzer nach dem Entsperren", async (t) => {
  const h = await newMrSetup();
  await h.warm();
  h.gl.fail = { network: true };
  const res = await h.api.poll();
  t.ok(!res.ok && res.transient, "Kurz nach Erfolg: still");
  t.eq(h.state.error, null, "kein Fehlertext");
  t.ok(h.badge.text !== "!", "kein rotes !");

  h.gl.fail = null;
  h.gl.mrs.push(navMr(h, 20));
  h.advance(60000);
  await h.api.poll();
  t.eq(shown(h).length, 1, "Nächste Minute holt nach, was in der Lücke kam");

  h.gl.fail = { network: true };
  h.advance(6 * 60000);
  await h.api.poll();
  t.ok(/unreachable/.test(h.state.error || ""), "Länger als 5 Min: Fehler wird angezeigt", h.state.error);
  t.eq(h.badge.text, "!", "mit rotem !");

  h.gl.fail = null;
  h.advance(60000);
  await h.api.poll(); // Erfolg setzt lastPoll
  h.gl.fail = { status: 401 };
  h.advance(60000);
  await h.api.poll();
  t.ok(/Token invalid/.test(h.state.error || ""), "401 auch direkt nach Erfolg sofort", h.state.error);
  h.dispose();
});

RN.suite("Liegengebliebene MRs · einmal am Tag erinnern", async (t) => {
  const h = await newMrSetup();
  const now = () => Date.parse(h.iso());
  const ago = (hours) => h.iso(now() - hours * 3600000);
  // Nächster Tag, 9 Uhr Ortszeit — unabhängig von der Zeitzone des Testrechners.
  const nextMorning = () => {
    const d = new Date(now());
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    h.advance(d - now());
    for (const k of Object.keys(h.notes)) delete h.notes[k];
  };
  h.gl.mrs.push(
    navMr(h, 1, { title: "Liegt rum", created_at: ago(100), updated_at: ago(100) }),
    navMr(h, 8, { created_at: ago(100), updated_at: ago(1) }), // langer Draft, gerade auf Ready gesetzt
    navMr(h, 2, { created_at: ago(72), reviewers: [h.other] }),
    navMr(h, 3, { created_at: ago(-20) }), // morgen früh erst 2 Stunden alt
    navMr(h, 4, { created_at: ago(72), draft: true }),
    navMr(h, 5, { created_at: ago(72), labels: ["dependencies"] }),
    navMr(h, 6, { created_at: ago(72), author: h.me }));
  await h.warm();
  await h.api.poll();
  t.eq(shown(h).length, 0, "Gerade erst beobachtet: heute noch keine Erinnerung");

  nextMorning();
  await h.api.poll();
  t.eq(shown(h).length, 1, "Am nächsten Morgen: eine Meldung");
  t.eq(shown(h)[0] && shown(h)[0].title, "!1 Liegt rum", "Nur der MR ohne Reviewer, kein Draft, kein ignoriertes Label, nicht deiner, nicht gerade erst bereit");
  t.eq(shown(h)[0] && shown(h)[0].message, "Open for 5 days without a reviewer, in " + NAV, "Text mit Alter und Pfad");
  t.ok(h.state.history[0] && h.state.history[0].stale, "Im Verlauf als Erinnerung markiert");
  for (const iid of [3, 8]) h.gl.mrs.splice(h.gl.mrs.findIndex((x) => x.iid === iid), 1); // würden morgen selbst liegen

  for (const k of Object.keys(h.notes)) delete h.notes[k];
  h.advance(60000);
  await h.api.poll();
  t.eq(shown(h).length, 0, "Am selben Tag nicht noch einmal");

  h.gl.mrs.push(navMr(h, 7, { title: "Auch alt", created_at: ago(30), updated_at: ago(30) })); // alt, also kein „neuer MR“
  nextMorning();
  await h.api.poll();
  const n = shown(h);
  t.eq(n.length, 1, "Zwei liegengebliebene: eine Sammelmeldung");
  t.eq(n[0] && n[0].title, "2 MRs without a reviewer", "Titel der Sammelmeldung");
  t.eq(h.state.history.filter((e) => e.stale && /merge_requests\/1$/.test(e.url)).length, 1,
    "Die Erinnerung von gestern wird ersetzt, nicht verdoppelt");

  h.state.settings.newMrs.stale = { enabled: false, hours: 24 };
  nextMorning();
  await h.api.poll();
  t.eq(shown(h).length, 0, "Ausgeschaltet: keine Erinnerung");

  h.state.settings.newMrs.stale = { enabled: true, hours: 168 };
  nextMorning();
  await h.api.poll();
  t.eq(shown(h).length, 1, "Eine Woche eingestellt: nur noch der älteste");
  h.dispose();
});

RN.suite("Liegengebliebene MRs · nach der Ruhezeit", async (t) => {
  const h = await newMrSetup();
  const now = () => Date.parse(h.iso());
  const at = (hour, minute) => {
    const d = new Date(now());
    if (d.getHours() * 60 + d.getMinutes() >= hour * 60 + minute) d.setDate(d.getDate() + 1);
    d.setHours(hour, minute, 0, 0);
    h.advance(d - now());
    for (const k of Object.keys(h.notes)) delete h.notes[k];
  };
  h.gl.mrs.push(navMr(h, 1, { title: "Liegt rum", created_at: h.iso(now() - 100 * 3600000), updated_at: h.iso(now() - 100 * 3600000) }));
  await h.warm();
  h.state.settings.quiet = { enabled: true, from: "19:00", to: "10:00", weekend: false };

  at(9, 0);
  h.gl.mrs.push(navMr(h, 2, { title: "Neu in der Ruhezeit" }));
  await h.api.poll();
  t.eq(shown(h).length, 0, "9 Uhr, Ruhezeit: nichts ploppt auf");
  t.ok(!h.state.history.some((e) => e.stale), "und noch keine Erinnerung im Verlauf");

  at(10, 1);
  await h.api.poll();
  const ids = Object.keys(h.notes);
  t.ok(ids.some((id) => id.startsWith("burst-")), "Nach der Ruhezeit: Sammelmeldung über das Gesammelte");
  t.ok(ids.some((id) => id.startsWith("g:") && h.notes[id].title === "!1 Liegt rum"), "und daneben die Erinnerung");
  h.dispose();
});
