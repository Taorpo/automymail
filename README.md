# AutoMyMail

An AI lead follow-up assistant for real estate agents, running entirely on
**Google Apps Script** — no servers, no hosting bill. The AI calls are billed
by Anthropic per use, under a daily cap you set (see [Safety controls](#safety-controls)).

Version **2.0.0-alpha.1** (v2 in progress; see [CHANGELOG.md](CHANGELOG.md) and
[the v2 plan](docs/plan/00_executive_summary.md)).

It watches a Gmail inbox, holds natural back-and-forth conversations with
new leads, and drafts booking-ready replies for the agent to review. It
**drafts** replies; it never sends email to a lead on its own.

## How it works

Every 10 minutes a time trigger runs `runCheck()` (`Code.gs`), which does
two passes:

1. **Inbox pass** — scans unread or last-2-days mail, skipping the agent's
   own address and AutoMyMail's own `[AutoMyMail]` summary emails.
2. **Stale-lead pass** — nudges leads who got proposed showing times 2+
   days ago but never confirmed.

For each new email from a lead:

- **Extractor** (`Extractor.gs`) — Claude Haiku classifies the intent
  (`new_lead`, `reply_with_info`, `confirming_time`, `closing`,
  `unrelated`) and pulls structured fields: area, budget, timeline,
  property type, availability, must-haves, and whether they're ready to book.
- **LeadDB** (`LeadDB.gs`) — merges the result into the lead's full profile
  in a Google Sheet (`leads` tab, keyed by email). Memory spans threads, so
  the bot remembers the whole conversation, not just the latest email.
- **Drafting** (`Drafting.gs`) — Claude Sonnet writes the reply in the
  agent's voice (`Voice.gs`) and saves it as a **Gmail draft** for human
  review. The only email ever actually *sent* is an internal summary to the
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
  failure, or, after 3 failed runs, **parked**: labeled
  `AutoMyMail/needs-review` in Gmail, with an alert emailed to you. One bad
  email never blocks the ones behind it.
- **Every AI call passes the guard first** (`Guard.gs`): kill switch, daily
  spending cap, and a circuit breaker.

## Safety controls

| Control | What it does | How you use it |
|---|---|---|
| Daily spending cap | Each AI response's token usage is priced and added up per day. A call that would pass the cap is refused; the rest of the day's mail waits until midnight. You get one alert per day when it happens. | `DAILY_CAP_USD` in Script Properties (default `1.00`) |
| Kill switch | Stops all AI calls and drafting. Set automatically by a bad API key, a retired model, or 5 AI errors in a row, with an alert email. | Run `pauseAutoMyMail()` / `resumeAutoMyMail()` from the editor |
| Status | Pause state, today's spend, the cap, the error streak. | Run `showGuardStatus()` and read the log |
| Alerts | Plain emails to you (subject starts with `[AutoMyMail]`), at most one of each kind per hour. | `AGENT_EMAIL` decides where they go |
| One run at a time | A script lock: a run that starts while another is going exits. | Nothing to do |
| Time budget | No new email is started after 270 s, so a run never hits Apps Script's 6-minute limit mid-email. | `RUN_BUDGET_SEC` |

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

`node docs/plan/audit_repro/audit_repro.js` re-runs the code audit's
reproductions; fixed ones print `NOT REPRO`.

## Setup

1. Create a **standalone** Apps Script project at
   [script.google.com](https://script.google.com) (not bound to a Sheet —
   it uses the Gmail and calendar of whichever Google account runs it).
2. Paste in the `.gs` files and `appsscript.json`, or push with
   [`clasp`](https://github.com/google/clasp).
3. In the editor: **Services (+) → Gmail API → Add** (the Advanced Gmail
   service, needed so drafts thread correctly with In-Reply-To headers).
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
| `AGENT_EMAIL` | optional | Defaults to the account running the script; used to skip your own mail and as the alert address |
| `DAILY_CAP_USD` | optional | Daily AI spending cap in US dollars (default `1.00`) |
| `MAX_ATTEMPTS` | optional | Runs an email may fail before it's parked for review (default `3`) |
| `BREAKER_THRESHOLD` | optional | AI errors in a row before pausing (default `5`) |
| `ALERT_THROTTLE_MIN` | optional | Minutes between alerts of the same kind (default `60`) |
| `RUN_BUDGET_SEC` | optional | Seconds after which a run starts no new email (default `270`) |
| `AMM_*` | AutoMyMail | Internal state: pause flag, daily spend ledger, error streak, attempt counters, alert times. Delete `AMM_PAUSED` only via `resumeAutoMyMail()`. |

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

- Portal leads (Zillow-style notifications from a no-reply sender) are filed
  under that sender, so they merge into one row and drafts are addressed to
  the no-reply address. **Don't run it on portal leads yet.**
- The 20-message scan can be filled by already-handled mail, so a new email
  can be delayed or missed on a busy inbox.
- Every inbox email still costs one small AI call to classify (no rule-based
  filter yet).
- An empty calendar still marks a lead as "times proposed".

## No secrets in this repo

There are no API keys, credentials, tokens, or real lead data here — and
there never will be. Configuration lives in Script Properties, set at deploy
time. If you fork this, bring your own Anthropic key.
