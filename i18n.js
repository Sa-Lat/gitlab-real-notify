// GitLab Real Notify – Texte der Oberfläche, Englisch und Deutsch.
// Geteilt von Service Worker, Popup und Einstellungen (klassisches Script,
// keine Module). Sprache: settings.lang = "auto" | "en" | "de"; „auto“ folgt
// der Browsersprache.

const I18N = {
  en: {
    // Benachrichtigungen (background.js)
    "todo.assigned": "assigned you",
    "todo.mentioned": "mentioned you",
    "todo.directly_addressed": "addressed you directly",
    "todo.review_requested": "requested your review",
    "todo.review_submitted": "submitted a review",
    "todo.approval_required": "needs your approval",
    "todo.build_failed": "pipeline failed",
    "todo.unmergeable": "can no longer be merged",
    "todo.merge_train_removed": "was removed from the merge train",
    "todo.member_access_requested": "requested access",
    "todo.marked": "added a todo for you",
    comments: "{n} new comments",
    merged: "Merged",
    closed: "Closed",
    reopened: "Reopened",
    by: " by {name}",
    approvedBy: " · approved by {names}",
    addedCommits: "{name} added {n} commits",
    newMr: "New MR in {path}",
    readyMr: "Ready for review in {path}",
    markedReady: "Marked as ready",
    burst: "{n} new events in GitLab",
    andMore: "and {n} more",
    staleMr: "Open for {age} without a reviewer, in {path}",
    ageHours: "{n} hours",
    ageDays: "{n} days",
    staleBurst: "{n} MRs without a reviewer",
    heldMsg: "Collected during your quiet time",
    err401: "Token invalid or expired. Please enter a new one in the settings.",
    err403: "No access. The token needs the read_api scope.",
    err429: "GitLab is rate limiting (too many requests). Retrying shortly.",
    errNet: "GitLab unreachable: {msg}",
    noSetup: "No GitLab URL or token set yet.",

    // Popup
    checkNow: "Check now",
    nothingNew: "Nothing new yet",
    clearAll: "Clear all",
    openAll: "Open all",
    openAllHint: "Open every notification in a background tab (one per MR or issue) and remove it from the list",
    clearDone: "Clear done",
    clearDoneHint: "Remove notifications for merged or closed MRs and issues, resolved threads, comments you (or your bot) have replied to, and new MRs that already have a reviewer",
    mrList: "MR list",
    settings: "Settings",
    remove: "Remove",
    removeNotification: "Remove notification: {title}",
    noToken: "No token set yet.",
    openSettings: "Open settings",
    justNow: "just now",
    minAgo: "{n} min ago",
    hAgo: "{n} h ago",
    mute: "Mute for 1 hour",
    mutedUntil: "Muted until {time} – click to unmute",
    quietActive: "Quiet time – notifications go to the list only. Click to mute for 1 hour",

    // Einstellungen
    pageTitle: "GitLab Real Notify · Settings",
    lede: "Notifications like GitLab’s “Participate”, right in your browser",
    save: "Save & check",
    urlLabel: "GitLab URL",
    tokenLabel: "Personal access token",
    tokenHint1: "From your own account; the ",
    tokenHint2: " scope is enough — the extension only reads.",
    tokenLink: "Create a token in GitLab",
    tokenHint3: "It stays local in this browser.",
    tokenSaved: "saved – leave empty to keep",
    intervalLabel: "Check interval",
    intervalHint: "Notifications arrive at most this fast. Less often means fewer requests to GitLab; the refresh button in the popup checks right away at any time.",
    everyMinute: "every minute",
    everyN: "every {n} minutes",
    langLabel: "Language",
    langAuto: "Browser language",
    mrHead: "Notify about new MRs",
    mrHint: "Reports non-draft MRs in these groups and projects — newly created or marked as ready. Your own and those you review are reported anyway.",
    nsLabel: "Groups and projects",
    nsPlaceholder: "e.g. example-group/team",
    nsHint: "Path or link from GitLab. Groups include subgroups. Unchecked: paused.",
    add: "Add",
    lblLabel: "Ignore labels",
    userLabel: "Alternative bot users",
    hotLabel: "Important labels",
    hotPlaceholder: "e.g. Bug or workflow::*",
    hotHint: "Highlighted in the popup list and always shown first, even when not all labels fit. * matches anything, e.g. workflow::* or *SLA*. Case doesn’t matter. Unchecked: paused.",
    mergeable: "Ready to merge",
    openTodos: "{n} to-dos",
    openTodosHint: "Your open to-dos in GitLab — they stay until you mark them done there",
    muteMr: "Mute",
    muteMrTitle: "Mute {title}: no more activity or reminders, to-dos still come",
    mutedLabel: "Muted",
    mutedHint: "Muted from the popup: no activity and no reminders, to-dos still come. Unchecked or removed: notified again.",
    reviewOnlyHead: "In MRs I review: wait for the review request",
    reviewOnlyHint: "Pushes and comments by the author stay quiet, even replies in your threads, until they request your review (again). Mentions, “ready”, merge/close and other reviewers still come.",
    quietHead: "Quiet time",
    quietFrom: "From",
    quietTo: "To",
    quietWeekend: "All weekend",
    quietHint: "No pop-ups during this time (your computer’s clock); everything still lands in the list and the badge. Afterwards you get one summary. In the popup, the bell mutes for an hour.",
    userPlaceholder: "e.g. @claude-bot",
    userHint: "Accounts that act for you, e.g. a bot commenting on your behalf. Nothing they do is notified (comments, to-dos, merges, new MRs), and their replies count as yours for “Clear done”. Unchecked: paused.",
    lblPlaceholder: "e.g. dependencies",
    lblHint: "MRs with any of these labels are not reported, e.g. Renovate MRs labeled “dependencies”.",
    staleOn: "Remind me about MRs nobody picks up",
    staleAfter: "Without a reviewer for",
    staleHint: "Once a day from 8:00: open MRs in these groups and projects that still have no reviewer. Ignored labels apply here too.",
    afterDay: "1 day",
    afterWeek: "1 week",
    removeItem: "Remove {name}",
    group: "Group",
    project: "Project",
    notFound: "not found",
    notSaved: "Not saved yet — click “Save & check” at the top.",
    connectedAs: "Connected as @{user}",
    connectedNow: "Connected as @{user}. Checking {interval} from now on.",
    missing: " Not found: {list} — typo or no access?",
    urlInvalid: "The URL must start with https://, e.g. https://gitlab.example.com.",
    noAccess: "Without access to {url} the extension cannot check anything.",
    checking: "Checking the connection …",
    unknownError: "Unknown error."
  },
  de: {
    "todo.assigned": "hat dich zugewiesen",
    "todo.mentioned": "hat dich erwähnt",
    "todo.directly_addressed": "spricht dich direkt an",
    "todo.review_requested": "bittet um dein Review",
    "todo.review_submitted": "hat ein Review abgegeben",
    "todo.approval_required": "braucht deine Genehmigung",
    "todo.build_failed": "Pipeline fehlgeschlagen",
    "todo.unmergeable": "lässt sich nicht mehr mergen",
    "todo.merge_train_removed": "wurde aus dem Merge Train genommen",
    "todo.member_access_requested": "bittet um Zugriff",
    "todo.marked": "hat ein Todo für dich angelegt",
    comments: "{n} neue Kommentare",
    merged: "Gemergt",
    closed: "Geschlossen",
    reopened: "Wieder geöffnet",
    by: " von {name}",
    approvedBy: " · genehmigt von {names}",
    addedCommits: "{name} hat {n} Commits hinzugefügt",
    newMr: "Neuer MR in {path}",
    readyMr: "Bereit für Review in {path}",
    markedReady: "Draft entfernt, bereit für Review",
    burst: "{n} neue Ereignisse in GitLab",
    andMore: "und {n} weitere",
    staleMr: "Seit {age} offen ohne Reviewer, in {path}",
    ageHours: "{n} Stunden",
    ageDays: "{n} Tagen",
    staleBurst: "{n} MRs ohne Reviewer",
    heldMsg: "Gesammelt während deiner Ruhezeit",
    err401: "Token ungültig oder abgelaufen. Bitte in den Einstellungen neu eintragen.",
    err403: "Kein Zugriff. Der Token braucht den Bereich read_api.",
    err429: "GitLab bremst gerade (zu viele Anfragen). Neuer Versuch gleich.",
    errNet: "GitLab nicht erreichbar: {msg}",
    noSetup: "Noch keine GitLab-Adresse oder kein Token eingetragen.",

    checkNow: "Jetzt prüfen",
    nothingNew: "Noch nichts Neues",
    clearAll: "Alle entfernen",
    openAll: "Alle öffnen",
    openAllHint: "Jede Meldung in einem Hintergrund-Tab öffnen (einer pro MR oder Issue) und aus der Liste nehmen",
    clearDone: "Erledigte entfernen",
    clearDoneHint: "Meldungen zu gemergten oder geschlossenen MRs und Issues, aufgelösten Threads und Kommentaren, auf die du (oder dein Bot) geantwortet hast, und neuen MRs, die schon einen Reviewer haben, entfernen",
    mrList: "MR-Liste",
    settings: "Einstellungen",
    remove: "Entfernen",
    removeNotification: "Meldung entfernen: {title}",
    noToken: "Noch kein Token eingetragen.",
    openSettings: "Einstellungen öffnen",
    justNow: "gerade eben",
    minAgo: "vor {n} Min",
    hAgo: "vor {n} Std",
    mute: "1 Stunde stumm",
    mutedUntil: "Stumm bis {time} – klicken zum Aufheben",
    quietActive: "Ruhezeit – Meldungen nur in der Liste. Klicken für 1 Stunde stumm",

    pageTitle: "GitLab Real Notify · Einstellungen",
    lede: "Benachrichtigungen wie bei „Beteiligt“, nur im Browser",
    save: "Speichern & prüfen",
    urlLabel: "GitLab-Adresse",
    tokenLabel: "Persönlicher Zugriffstoken",
    tokenHint1: "Aus deinem eigenen Konto, Bereich ",
    tokenHint2: " genügt — die Erweiterung liest nur.",
    tokenLink: "Token in GitLab anlegen",
    tokenHint3: "Er bleibt lokal in diesem Browser.",
    tokenSaved: "gespeichert – leer lassen zum Behalten",
    intervalLabel: "Wie oft prüfen",
    intervalHint: "So schnell kommen Meldungen höchstens. Seltener heißt weniger Anfragen an GitLab; der Aktualisieren-Knopf im Popup prüft jederzeit sofort.",
    everyMinute: "jede Minute",
    everyN: "alle {n} Minuten",
    langLabel: "Sprache",
    langAuto: "Browsersprache",
    mrHead: "Bei neuen MRs benachrichtigen",
    mrHint: "Meldet MRs ohne Draft in diesen Gruppen und Projekten — neu angelegt oder auf Ready gesetzt. Deine eigenen und solche, in denen du Reviewer bist, kommen ohnehin.",
    nsLabel: "Gruppen und Projekte",
    nsPlaceholder: "z. B. example-group/team",
    nsHint: "Pfad oder Link aus GitLab. Gruppen schließen Untergruppen ein. Ohne Häkchen: pausiert.",
    add: "Hinzufügen",
    lblLabel: "Labels ignorieren",
    userLabel: "Alternative Bot-Nutzer",
    hotLabel: "Wichtige Labels",
    hotPlaceholder: "z. B. Bug oder workflow::*",
    hotHint: "Werden in der Popup-Liste hervorgehoben und immer zuerst gezeigt, auch wenn nicht alle Labels passen. * steht für beliebige Zeichen, z. B. workflow::* oder *SLA*. Groß/klein egal. Ohne Häkchen: pausiert.",
    mergeable: "Bereit zum Mergen",
    openTodos: "{n} To-dos",
    openTodosHint: "Deine offenen To-dos in GitLab — sie bleiben, bis du sie dort erledigst",
    muteMr: "Stummschalten",
    muteMrTitle: "{title} stummschalten: keine Aktivität und keine Erinnerungen mehr, To-dos kommen weiter",
    mutedLabel: "Stummgeschaltet",
    mutedHint: "Im Popup stummgeschaltet: keine Aktivität und keine Erinnerungen, To-dos kommen weiter. Ohne Häkchen oder entfernt: wieder gemeldet.",
    reviewOnlyHead: "In MRs, die ich reviewe: auf die Review-Anfrage warten",
    reviewOnlyHint: "Pushes und Kommentare des Autors bleiben still, auch Antworten in deinen Threads, bis er dich (erneut) um ein Review bittet. Erwähnungen, „Ready“, Merge/Close und andere Reviewer kommen weiter.",
    quietHead: "Ruhezeit",
    quietFrom: "Von",
    quietTo: "Bis",
    quietWeekend: "Ganzes Wochenende",
    quietHint: "In dieser Zeit ploppt nichts auf (Uhr dieses Rechners); alles landet trotzdem in der Liste und im Badge. Danach kommt eine Sammelmeldung. Im Popup schaltet die Glocke für eine Stunde stumm.",
    userPlaceholder: "z. B. @claude-bot",
    userHint: "Konten, die für dich handeln, etwa ein Bot, der in deinem Namen kommentiert. Was sie tun, wird nicht gemeldet (Kommentare, To-dos, Merges, neue MRs), und ihre Antworten zählen bei „Erledigte entfernen“ als deine. Ohne Häkchen: pausiert.",
    lblPlaceholder: "z. B. dependencies",
    lblHint: "MRs mit einem dieser Labels werden nicht gemeldet, etwa Renovate-MRs mit „dependencies“.",
    staleOn: "An MRs erinnern, die niemand übernimmt",
    staleAfter: "Ohne Reviewer seit",
    staleHint: "Einmal am Tag ab 8 Uhr: offene MRs in diesen Gruppen und Projekten, die noch keinen Reviewer haben. Ignorierte Labels gelten auch hier.",
    afterDay: "1 Tag",
    afterWeek: "1 Woche",
    removeItem: "{name} entfernen",
    group: "Gruppe",
    project: "Projekt",
    notFound: "nicht gefunden",
    notSaved: "Noch nicht gespeichert — oben auf „Speichern & prüfen“ klicken.",
    connectedAs: "Verbunden als @{user}",
    connectedNow: "Verbunden als @{user}. Ab jetzt wird {interval} geprüft.",
    missing: " Nicht gefunden: {list} — Tippfehler oder kein Zugriff?",
    urlInvalid: "Die Adresse muss mit https:// beginnen, etwa https://gitlab.example.com.",
    noAccess: "Ohne Zugriff auf {url} kann die Erweiterung nichts abfragen.",
    checking: "Prüfe die Verbindung …",
    unknownError: "Unbekannter Fehler."
  }
};

// „auto“ (oder nichts) -> Browsersprache, sonst die gewählte; unbekannt -> Englisch.
function langOf(setting) {
  const l = setting === "en" || setting === "de" ? setting
    : String((typeof navigator !== "undefined" && navigator.language) || "en").slice(0, 2).toLowerCase();
  return I18N[l] ? l : "en";
}

// Fehlt ein Text in einer Sprache, gilt der englische — nie ein leeres Feld.
function tr(lang, key, vars) {
  const s = (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
  return s.replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
}

// Statische Texte im HTML: data-i18n (Text), data-i18n-placeholder, -title, -aria.
function applyI18n(lang) {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = tr(lang, el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-placeholder]")) el.placeholder = tr(lang, el.dataset.i18nPlaceholder);
  for (const el of document.querySelectorAll("[data-i18n-title]")) el.title = tr(lang, el.dataset.i18nTitle);
  for (const el of document.querySelectorAll("[data-i18n-aria]")) el.setAttribute("aria-label", tr(lang, el.dataset.i18nAria));
}

// ---------- Gemeinsam: wichtige Labels ----------
// Service Worker und Popup laden diese Datei ohnehin — deshalb liegt der
// Vergleich hier statt doppelt.

// „*“ steht für beliebig viele Zeichen, Groß/klein egal: „workflow::*“, „*SLA*“.
// Ohne RegExp: viele Sterne auf langen Labels können so nicht ausufern.
function globMatch(pattern, text) {
  const p = String(pattern).toLowerCase();
  const s = String(text).toLowerCase();
  let pi = 0, si = 0, star = -1, from = 0;
  while (si < s.length) {
    if (pi < p.length && p[pi] === s[si]) { pi++; si++; }
    else if (pi < p.length && p[pi] === "*") { star = pi++; from = si; }
    else if (star >= 0) { pi = star + 1; si = ++from; } // Stern frisst ein Zeichen mehr
    else return false;
  }
  while (p[pi] === "*") pi++;
  return pi === p.length;
}

// Eine Gruppe pro MR/Issue: der Link ohne #… (ohne Link die Meldung selbst).
// Systemmeldung, Popup und „Alle öffnen“ gruppieren alle hiermit.
function groupKey(e) {
  return (e.url || e.id).replace(/#.*$/, "");
}

// Was auf dich wartet (To-do), zuerst; sonst bleibt die Reihenfolge.
function todoFirst(list) {
  return list.filter((e) => e.todo).concat(list.filter((e) => !e.todo));
}

// importantLabels aus den Einstellungen -> Prüffunktion für einen Label-Namen.
function importantMatcher(list) {
  const pats = (Array.isArray(list) ? list : []).filter((l) => l && l.on && l.name).map((l) => String(l.name));
  return (name) => pats.some((p) => globMatch(p, name));
}
