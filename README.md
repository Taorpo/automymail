# AutoMyMail

An AI lead follow-up assistant for real estate agents, running entirely on
**Google Apps Script** — no servers, no hosting bill. The AI calls are billed
by Anthropic per use, under a daily cap you set (see [Safety controls](#safety-controls)).

Version **2.0.0-alpha.2** (v2 in progress; see [CHANGELOG.md](CHANGELOG.md) and
[the v2 plan](docs/plan/00_executive_summary.md)).

It watches a Gmail inbox, holds natural back-and-forth conversations with
new leads, and drafts booking-ready replies for the agent to review. It
**drafts** replies; it never sends email to a lead on its own.

## How it works

Every 10 minutes a time trigger runs `runCheck()` (`Code.gs`), which does
two passes:

1. **Inbox pass** — handles inbox mail that arrived since the last run
   (`Intake.gs`, from Gmail's mailbox history), oldest first, plus anything
   an earlier run didn't get to.
2. **Stale-lead pass** — nudges leads who got proposed showing times 2+
   days ago but never confirmed.

For each new email:

- **Filter** (`Filter.gs`) — free rules, no AI call: drops your own mail,
  AutoMyMail's emails, auto-replies, bounces, newsletters and other bulk
  mail, plain no-reply mail, senders you blocked, and threads you labeled
  `AutoMyMail/do-not-process`. Lead-portal and form notifications always
  pass.
- **Sources** (`Sources.gs`) — works out who the email is about: the person
  who wrote it, or the buyer named in a portal or website-form
  notification. If there are several candidates (a digest) or none (phone
  only), nothing is drafted: the email goes to you for review.
- **Extractor** (`Extractor.gs`) — Claude Haiku classifies the intent
  (`new_lead`, `reply_with_info`, `confirming_time`, `closing`,
  `unrelated`) and pulls structured fields: area, budget, timeline,
  property type, availability, must-haves, and whether they're ready to book.
- **LeadDB** (`LeadDB.gs`) — merges the result into the lead's profile in
  a Google Sheet (`leads` tab, keyed by the lead's own email address), with
  a short rolling summary of their last 3 emails. Memory spans threads.
- **Drafting** (`Drafting.gs`) — Claude Sonnet writes the reply in the
  agent's voice (`Voice.gs`) and saves it as a **Gmail draft** for human
  review, addressed to the lead: in their thread if they wrote to you, as a
  new email if they came through a portal or form. The only email ever actually *sent* is an internal summary to the
  agent when a lead confirms a showing time.
- **CalendarMatcher** (`CalendarMatcher.gs`) — when a lead is ready to book,
  it reads the agent's real calendar for blocks marked available and proposes
  2–3 concrete times.

Deliberate safety rules:

- **Slot selection is plain code, never the AI.** The model is handed
  pre-formatted date labels and told to copy them verbatim — it can't
  invent or shift a time.
- **It never changes read/unread state** in your inbox.
- **No email is dropped silently.** Each one is handled (drafted, or skipped
  as not needing a reply), retried on the next run after a temporary
  failure, or **parked**: labeled `AutoMyMail/needs-review` in Gmail, with
  an alert emailed to you. An email is parked when AutoMyMail can't tell who
  the lead is, or after 3 failed runs. One bad email never blocks the ones
  behind it.
- **It never guesses who to reply to.** Unclear contacts go to you.
- **Lead text is stored as text.** Nothing a lead writes can become a
  formula in your sheet.
- **Every AI call passes the guard first** (`Guard.gs`): kill switch, daily
  spending cap, and a circuit breaker.

## Safety controls

| Control | What it does | How you use it |
|---|---|---|
| Daily spending cap | Each AI response's token usage is priced and added up per day. A call that would pass the cap is refused; the rest of the day's mail waits until midnight. You get one alert per day when it happens. | `DAILY_CAP_USD` in Script Properties (default `1.00`) |
| Kill switch | Stops all AI calls and drafting. Set automatically by a bad API key, a retired model, or 5 AI errors in a row, with an alert email. | Run `pauseAutoMyMail()` / `resumeAutoMyMail()` from the editor |
| Status | Pause state, today's spend, the cap, the error streak, emails waiting. | Run `showGuardStatus()` and read the log |
| Alerts | Plain emails to you (subject starts with `[AutoMyMail]`), at most one of each kind per hour. | `AGENT_EMAIL` decides where they go |
| One run at a time | A script lock: a run that starts while another is going exits. | Nothing to do |
| Time budget | No new email is started after 270 s, so a run never hits Apps Script's 6-minute limit mid-email. | `RUN_BUDGET_SEC` |
| AI emails per run | At most 15 emails reach the AI per run; the rest wait for the next run, so a flood of mail can't spend the day's cap at once. | `MAX_AI_EMAILS_PER_RUN` |
| Do not process | AutoMyMail ignores any thread with this label. | Add the Gmail label `AutoMyMail/do-not-process` |

As a second layer, give AutoMyMail its own Anthropic Console workspace with a
monthly **workspace spend limit**. When the limit is hit, the API refuses
requests and AutoMyMail pauses itself after 5 refusals in a row.

## Tests

```
node test/run.js        # or: npm test
```

Runs locally against a mock of the Apps Script services (`test/mock.js`),
with synthetic data only. Nothing touches a real inbox, sheet or the
Anthropic API. The suites:

- `characterization.test.js`: today's merge rules, listing-link block,
  ready-to-book logic, slot selection and formatting, locked in before any
  refactor. These replace the original 20-check parity harness, which isn't
  in this repo.
- `guard.test.js`: the cap, kill switch, breaker, attempts and alerts, and
  how API errors are classified.
- `faults.test.js`: failures injected through `runCheck()` (bad key, retired
  model, rate limits, network errors, failing drafts and sheet writes, the
  cap, the time budget, the lock). Each one also checks that read state is
  untouched and that no email goes to anyone but the agent.
- `sources.test.js`: contact resolution and the filter rules.
- `intake.test.js`: history sync, the first-run and expired-history
  search, the waiting queue, mail that isn't inbound inbox mail.
- `leaddb.test.js`: text-safe cells, the summary, contact columns, older
  sheets.
- `pipeline.test.js`: the whole path through `runCheck()`, including all 85
  corpus emails: every draft must go to the expected person.

`node test/eval_rules.js` scores the no-AI rules on 85 synthetic emails
(`test/corpus.js`; the portal formats are guesses, not real samples).

`node docs/plan/audit_repro/audit_repro.js` re-runs the code audit's
reproductions; fixed ones print `NOT REPRO`.

## Setup

1. Create a **standalone** Apps Script project at
   [script.google.com](https://script.google.com) (not bound to a Sheet —
   it uses the Gmail and calendar of whichever Google account runs it).
2. Paste in the `.gs` files and `appsscript.json`, or push with
   [`clasp`](https://github.com/google/clasp).
3. In the editor: **Services (+) → Gmail API → Add** (the Advanced Gmail
   service: drafts that thread correctly, and the mailbox history AutoMyMail
   reads new mail from).
4. Run `setup()` in `Setup.gs` — creates the "AutoMyMail Leads" spreadsheet
   (tabs: `leads`, `processed`) and stores its ID.
5. Run `storeApiKey()` in `Setup.gs` — saves your Anthropic API key. You'll
   be prompted to paste it; it goes to Script Properties, never into code.
6. Optional: the self-test functions in `Setup.gs`. Note that
   `testMergeLogic` writes test rows into your real leads sheet, and
   `testDraftReply` / `testProposeTimes` make real (cheap) API calls. The
   local tests above cover the same logic without either.
7. Set `DAILY_CAP_USD` if $1/day doesn't suit you, then run
   `installTriggers()` to start the 10-minute check loop.

### Script Properties

| Property | Set by | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | `storeApiKey()` | Anthropic API key (Haiku for extraction, Sonnet for drafting) |
| `LEAD_SHEET_ID` | `setup()` | ID of the "AutoMyMail Leads" spreadsheet |
| `AGENT_EMAIL` | optional | Where alerts go, and one of your own addresses. Defaults to the account running the script |
| `AGENT_ALIASES` | optional | Other addresses that are you (comma-separated), so your mail from them is never treated as a lead |
| `BLOCK_SENDERS` | optional | Addresses or domains never treated as leads, comma-separated (e.g. `family.example, school.edu`) |
| `LEAD_SOURCE_DOMAINS` | optional | Extra lead-portal domains whose emails always pass the filter (comma-separated) |
| `MAX_AI_EMAILS_PER_RUN` | optional | Emails that may reach the AI per run (default `15`) |
| `DAILY_CAP_USD` | optional | Daily AI spending cap in US dollars (default `1.00`) |
| `MAX_ATTEMPTS` | optional | Runs an email may fail before it's parked for review (default `3`) |
| `BREAKER_THRESHOLD` | optional | AI errors in a row before pausing (default `5`) |
| `ALERT_THROTTLE_MIN` | optional | Minutes between alerts of the same kind (default `60`) |
| `RUN_BUDGET_SEC` | optional | Seconds after which a run starts no new email (default `270`) |
| `AMM_*` | AutoMyMail | Internal state: pause flag, daily spend ledger, error streak, attempt counters, alert times, Gmail history position, emails waiting. Delete `AMM_PAUSED` only via `resumeAutoMyMail()`. |

Manage them any time via **Project settings → Script properties**.

## Project history

AutoMyMail started as a Python prototype (Gmail API + Anthropic SDK +
SQLite, running 24/7 on a Render web service). It worked, but a $7+/month
server to check email felt wrong, so it was ported to Apps Script, where the
hosting runs free inside Google's quota (the AI calls are still billed per use). This repo holds the Apps Script
version — the one that's actually deployed.

## Built with AI assistance

This project was developed with AI-assisted coding (Claude). I designed the
workflow and safety rules, directed the implementation, wrote and ran the
parity tests, troubleshot the edge cases (silently-dropped confirmations,
per-item dedup, Unicode stdout crashes), and did the Apps Script migration.
If you ask me about any file here, I can walk you through what it does and
why it's shaped that way.

## Limitations

- Replies are **drafts** — a human reviews and sends every one. That's a
  feature, not a bug.
- It proposes showing times; it does **not** create calendar bookings
  automatically.
- Extraction quality depends on the lead writing something legible; vague
  one-liners get a clarifying question, not a guess.
- Apps Script quotas apply (UrlFetch calls, Gmail reads, and 90 min/day of
  trigger runtime on consumer Gmail accounts) — fine for a solo agent's
  inbox, not for bulk outreach.

### Known issues being fixed in v2

From the code audit (`docs/plan/02_automymail_audit.md`); details in
[CHANGELOG.md](CHANGELOG.md).

- **Not ready for real mail yet.** The extractor prompt changed in step b
  and hasn't been evaluated on the real model, and the Gmail history calls
  haven't run on a live account. Both happen in step c.
- Portal handling is generic: it hasn't been checked against real portal
  emails, only synthetic guesses.
- The rules filter about 69% of non-lead mail in the synthetic tests
  (target 80%). Mail written by people (family, classmates, vendors) still
  costs one small AI call each; `BLOCK_SENDERS` cuts that down.
- An empty calendar still marks a lead as "times proposed".

## No secrets in this repo

There are no API keys, credentials, tokens, or real lead data here — and
there never will be. Configuration lives in Script Properties, set at deploy
time. If you fork this, bring your own Anthropic key.
