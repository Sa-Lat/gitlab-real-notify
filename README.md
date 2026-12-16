# GitLab Real Notify

![GitLab Real Notify – Review me, maybe?](.github/social-preview.png)

Browser extension (Chrome, Firefox) that brings GitLab's **Participate**
notification level to your desktop: desktop notifications for comments on your
MRs and issues, review requests, mentions, approvals, merges, failed pipelines,
drafts that became ready, and more. A popup keeps the recent ones so you can
work through them.

It only reads from GitLab, needs nothing but a personal token with `read_api`,
and keeps everything in your browser. No server in between, no AI, no
tracking: see [Security and privacy](#security-and-privacy).

<p>
  <img src=".github/screenshots/popup.png" alt="Popup with recent notifications (light)" width="380">
  <img src=".github/screenshots/popup-dark.png" alt="Popup with recent notifications (dark)" width="380">
</p>

## What you get notified about

**GitLab to-dos**: everything GitLab puts on your to-do list:

| To-do | Example |
| --- | --- |
| Review requested | Anna requested your review |
| Assigned | Anna assigned you |
| Mentioned / addressed directly | Anna mentioned you: “Hey, can you check …” |
| Approval required | Anna needs your approval |
| Review submitted on your MR | Ben submitted a review |
| Pipeline failed | Pipeline failed |
| Can no longer be merged (conflict) | Can no longer be merged |
| Removed from merge train | Was removed from the merge train |
| Access requested, to-do added by hand | Anna requested access |

**Activity on MRs and issues you're involved in.** Those are MRs and issues
you created, are assigned to or review, threads you commented on (until 30
days without activity) and the targets of your to-dos. Pushes, approvals and
“ready” only come for MRs you created, are assigned to or review; where you
only commented, you get the replies and merge/close:

| Event | Example |
| --- | --- |
| New comments | Anna: Looks good, but please add tests · or “Anna, Ben: 4 new comments · Looks good, but …” |
| New commits pushed | Anna added 3 commits |
| Approved / approval revoked | Ben approved this merge request |
| Draft removed, ready for review | Marked as ready by Anna |
| Merged (with who approved) | Merged by Anna · approved by Ben |
| Closed / reopened | Closed by Anna |
| Your MR can be merged (approved, pipeline passed, nothing open) | Ready to merge |

**Comments and pushes wait until things calm down:** they come once nothing
new has happened on that MR for 10 minutes (at the latest after an hour), so
someone answering review threads one by one gives you one notification, “Max:
11 new comments”, not five. Merge, close, reopen, “ready” and approvals come
right away, with whatever was held back.

Everything that happens on one MR between two checks becomes **one**
notification, e.g. “Merged by Anna · approved by Ben · Anna added 2 commits”.
Later events on the same MR or issue replace that pop-up instead of adding a
second one: it shows the two newest unread events and “and N more”. Clicking
it opens the newest one and clears the whole MR.

**New MRs** (optional, in groups and projects you choose): non-draft MRs that
appear for the first time, “New MR in team/app by Anna”, or, if they were
created as a draft earlier, “Ready for review in team/app by Anna”. Not for MRs
you created, review or are assigned to (those come as to-dos), and not with a
label you ignore.

**MRs nobody picks up** (with New MRs, on by default): once a day from 8:00
(not during quiet time), “Open for 3 days without a reviewer, in team/app” for
each open non-draft MR in those groups that has had no reviewer and no change
for longer than you set (4 hours to a week, default one day), so a long draft
marked ready yesterday waits a full period first. Several come as one pop-up, “4 MRs
without a reviewer”. Today's reminder replaces yesterday's in the list, so an
MR you clicked away comes back the next morning until someone takes it.

**Summaries:**

- 6 or more at once (e.g. after sleep): “14 new events in GitLab”.
- After quiet time: “9 new events in GitLab · Collected during your quiet
  time”, only if something is still unread.

**Not notified:** your own actions and those of your alternative bot users;
label, milestone and description changes; review requests and assignments
to others; mentions a second time as a
comment (they come as a to-do); with “wait for the review request” on, pushes
and comments by the author of an MR you review, until they request your
review (again). Connection problems don't pop up: they show
as “!” on the icon and as a message in the popup.

## The popup

- **One entry per MR or issue** (up to 200 notifications), newest first: the
  title once, below it at most two events and “and N more”. An MR with a
  single event stays one plain row. MRs waiting for
  you (a to-do: review request, mention, failed pipeline …) stand on top with a
  pink line and the to-do in bold, followed by a stronger divider. Unread ones
  are bold with a dot until you open the popup again. The badge on the icon
  counts the unread notifications.
- **Times** show when it happened in GitLab, not when it was checked, so a
  comment from 3 a.m. doesn't say “just now” in the morning. The tooltip has
  the exact time.
- **Labels** of the MR or issue appear as small chips on one line; what doesn't
  fit is counted as “+N”. Your **important labels** are highlighted and always
  come first.
- **Click** the title or an event to open it in GitLab; the whole MR leaves
  the list. **×** removes it without opening. The **crossed-out bell** next to
  it (shown on hover or keyboard focus) mutes that MR or issue for good: no more activity or reminders, to-dos
  still come. Muted ones are listed in the settings, where you can unmute them.
- **Open all** opens every notification in a background tab, one per MR or
  issue, and takes them off the list.
- **Clear done** asks GitLab and removes what needs nothing from you anymore:
  merged or closed MRs and issues, resolved threads, comments you (or your bot)
  replied to, and new MRs and reminders whose MR now has a reviewer.
- **Clear all** empties the list.
- **Bell** mutes pop-ups for an hour (crossed out while quiet); **↻** checks
  right away. The footer links to your open **to-dos** in GitLab (“3 to-dos”,
  they stay until you mark them done there, even after you clicked the
  notification away), your MR list and the settings.

## Settings

<img src=".github/screenshots/settings.png" alt="Settings page with URL, token, interval, language, quiet time, waiting for the review request, important labels, bot users, new-MR options and the reminder for MRs nobody picks up" width="720">

- **GitLab URL** and **token**: a personal access token of your own account
  with scope `read_api`. The settings link straight to creating one.
- **Check interval:** every 1–30 minutes, default 1.
- **Language:** English or German, default follows the browser.
- **Quiet time:** a time window (may span midnight) and/or the whole weekend
  without pop-ups, by your computer's clock. Everything still lands in the
  list and the badge; afterwards you get one summary.
- **In MRs I review: wait for the review request** (off by default): the
  author's pushes and comments stay quiet, replies in your threads too, until
  they request your review (again); that comes as a to-do. Mentions, “marked
  as ready”, merge/close and other reviewers' comments still come.
- **Important labels:** highlighted in the popup and always shown first. `*` is
  a wildcard, e.g. `workflow::*` or `*SLA*`.
- **Alternative bot users:** accounts that act for you, e.g. a bot commenting
  in your name. Nothing they do is notified, and their replies count as yours
  for “Clear done”.
- **New MRs:** groups (including subgroups) or projects to watch, plus labels
  to ignore, e.g. `dependencies` for Renovate MRs. Below that, the reminder for
  MRs nobody picks up: on or off, and after how long without a reviewer.

Each list entry can be paused with its checkbox.

## Security and privacy

**Where is my token?** In your browser's extension storage
(`chrome.storage.local`) on this computer, in your browser profile. Other
websites and other extensions can't read it. It is not encrypted there, the
same as a password in a config file: anyone with access to your browser
profile could read it. Removing the extension deletes it.

**Where does it go?** Only to the GitLab URL you entered, over HTTPS, in the
`PRIVATE-TOKEN` header. Never in a URL, never in an error message, never to
the popup or settings page (they only learn *whether* a token is set). If you
change the GitLab URL, you must enter the token again, so a typo in the URL
can't send your token to a stranger.

**What can it do with it?** As little as possible:

- Scope `read_api` is enough. The extension never writes to GitLab: there is
  exactly one place that talks to GitLab, and it only sends GET requests.
- Browser permissions: storage, alarms (for the check interval),
  notifications, and access to your one GitLab host, which you grant
  explicitly on first save. It gives up access to an old host when you switch.
  No access to your tabs, history or other websites.

**Is AI involved?** No. The extension contains no AI, sends nothing to an AI
service, and talks to no server except your GitLab. No analytics, no
telemetry, no tracking, fonts and icons are bundled.

**What is stored?** Settings, the last 200 notifications (titles, short
comment excerpts, links, labels) and the check state, all locally in the
browser. Nothing leaves your computer except the requests to your GitLab.

**Keep in mind:**

- Notifications show MR titles and comment excerpts in your operating
  system's notification center, and depending on your OS settings on the lock
  screen. On Windows: Settings → System → Notifications → your browser.
- Give the token an expiry date in GitLab and revoke it when you stop using
  the extension.

## Installation

> **Not published yet.** There is no official build in the Chrome Web Store or
> on addons.mozilla.org — for now you install it from source in developer mode.

**Chrome:** `chrome://extensions` → Developer mode → *Load unpacked* → repo
folder.

**Firefox ≥ 128:**

```bash
python firefox.py
```

Then `about:debugging#/runtime/this-firefox` → *Load Temporary Add-on* →
`dist/firefox/manifest.json`. Lasts until restart. For a permanent install,
sign it once: `npx web-ext sign --channel=unlisted --source-dir dist/firefox`.

The settings open after installation. Enter URL and token and click **Save &
check**: the browser asks once for access to your GitLab. The first check only
records the current state, so you won't get a flood of old notifications;
from then on, new things arrive.

---

## How it works

GitLab has no API for “Participate” notifications, so the extension polls the
REST API and works it out itself:

1. **To-dos** (`/todos`): new ones become notifications.
2. **Threads you commented on** (`/events?action=commented`): those MRs and
   issues are watched for 30 days after the last activity.
3. **What changed** (`updated_after` on your MRs, issues and watched ones):
   for each changed item it fetches the new notes and compares state and draft
   flag with what it saw last time. While comments on an item are being held
   back (until 10 minutes of quiet), that item is queried on every check.
4. **New MRs** in the chosen groups/projects, if switched on. Once a day, one
   more request per group/project for MRs without a reviewer (reminder).
5. **Your open MRs** (one request): which can be merged now. A finished
   pipeline doesn't change an MR's `updated_at`, so step 3 wouldn't see it.

Details:

- **Read only.** Every request goes through `get()`, which only knows GET. A
  test checks that there is no other `fetch` and no write verb in the code.
- **Nothing lost, nothing twice.** Checks run one after another; state and
  history are saved in one write at the end. If a check fails, the next one
  repeats it from the last success. After sleep or a closed browser it catches
  up from there. Short network hiccups after unlocking stay silent.
- **Load:** about 10–20 mostly empty requests per check, plus one per changed
  MR/issue and one per project with watched items. Open to-dos keep their MR or
  issue watched, so many open to-dos across many projects mean noticeably more
  (e.g. ~80 per check with 300 to-dos in 40 projects). Rate limits (`429`) are
  respected.
- **Storage:** history is capped at 200 notifications, labels at 8 per
  notification; comment texts are cut before processing, so a huge comment
  can't stall a check.
- **Token:** see [Security and privacy](#security-and-privacy).

**Limitations:**

- Threads you unsubscribed from in GitLab are still reported.
- Threads you only commented on drop out after 30 days of inactivity.
- System notes (commits, approvals, review requests) are matched on their
  English text.
- Quiet time and relative times (“5 min ago”) use your computer's clock; the
  times themselves come from GitLab.

## Development

| File | |
| --- | --- |
| `background.js` | Service worker: polling, state, notifications |
| `popup.*`, `options.*`, `theme.css` | UI, no framework |
| `i18n.js` | All UI and notification texts (en, de), plus the label wildcard match; shared by service worker, popup and settings |
| `tests/` | Browser tests against the real `background.js`, with Chrome and GitLab doubles |
| `firefox.py` | Builds `dist/firefox/` (`background.scripts`, Gecko ID) |
| `icons/make.py` | Generates the icons and `.github/social-preview.png` (Pillow) |

Run the tests:

```bash
python -m http.server 8000
```

Then open `http://127.0.0.1:8000/tests/`. The page title shows `PASS` or
`FAIL n`.

**Release:** bump the version in `manifest.json`, update `CHANGELOG.md`, run
`python firefox.py`, tag `vX.Y.Z`.
