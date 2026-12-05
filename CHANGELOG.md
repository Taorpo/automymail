# Changelog

All notable changes to AutoMyMail. Versions follow [semver](https://semver.org/).
`2.0.0` ships when the v2 plan is complete (`docs/plan/03_automymail_v2_spec.md` §9);
until then each build step is an alpha. Audit IDs (A1, B2, …) refer to
`docs/plan/02_automymail_audit.md`.

## [2.0.0-alpha.2] — 2026-12-05

v2 step b: intake, filter, contact. Portal and form leads now get a draft
addressed to the buyer, not the portal. **Still not for real mail:** the
new extractor prompt has only met the mock (it needs the real-model eval),
and the Gmail API calls are modeled from Google's docs, not yet run on a
live account (step c).

### Added
- `Intake.gs`: reads Gmail's mailbox history since the last run (`Gmail.Users.History.list`) instead of re-scanning recent threads.
  - New message ids join a queue (`AMM_PENDING`) before any is handled. Emails a run doesn't reach go first next run, oldest first.
  - First run, or when Gmail no longer has the history (it answers 404, typically after a week or more of not running): a search of the last 2 days of inbox mail, with an alert.
  - The queue holds 300. Over that, the oldest are dropped with an alert.
- `Filter.gs`: free rules that run before any AI call. They drop:
  - your own mail;
  - AutoMyMail's own emails;
  - anything labeled `AutoMyMail/do-not-process`;
  - senders in `BLOCK_SENDERS`;
  - auto-replies and bounces;
  - bulk mail (`List-Unsubscribe`, `List-Id`, `Precedence: bulk`);
  - plain no-reply mail.

  Mail from a known lead source, or anything that reads like a form submission, always passes.
- `Sources.gs` finds who an email is about, without an AI call:
  - a person writing directly: their address, or their Reply-To;
  - a portal, form or no-reply sender: its Reply-To, then a labeled "Email:" field, then one other address in the text;
  - a teammate's forward: the person inside the forward.
- **Review instead of guessing.** A lead with several possible addresses (a digest, a co-buyer) or none (phone only) isn't drafted. It goes under `AutoMyMail/needs-review` with an alert, which includes the phone number if there is one.
- New Script Properties:
  - `AGENT_ALIASES`
  - `BLOCK_SENDERS`
  - `LEAD_SOURCE_DOMAINS`
  - `MAX_AI_EMAILS_PER_RUN` (default 15)
- New lead sheet columns:
  - `name`
  - `phone`
  - `source`
  - `summary`
  - `first_seen_at`
  - `last_inbound_at`
- Tests: 123, up from 74. Rules eval: `node test/eval_rules.js`, on 85 synthetic emails.

### Changed
- **Leads are keyed on the person, not the From address.** Two portal leads no longer merge into one row.
- **Where drafts go:**
  - A person's own email is answered in its thread, as before.
  - A buyer found in a portal or form email gets a new email with a plain subject ("About 12 Example St" or "Your home search"). Later drafts go in that new thread.
  - A portal relay address in Reply-To is answered in the portal's thread.
- **First-run scan.** The first run looks at the last 2 days of inbox mail. Old unread mail is no longer picked up. Archived mail and mail filtered out of the inbox are skipped, as before.
- **What the AI sees:**
  - The extractor gets From/Reply-To/Subject and the text the sender wrote: quoted replies stripped, 6,000 characters max, inside `<email>` tags.
  - Its prompt now says that a portal or form notification relaying a person's inquiry is a lead, and that email content is data, not instructions.
  - The drafter gets the stripped text too.
- **How text is stored in the sheet:**
  - Lead text is written so Sheets stores it exactly as typed (a leading apostrophe, which Sheets hides).
  - The old `conversation_history` column is no longer read or written. AutoMyMail leaves it alone; delete it whenever you like.
  - Columns are found by header name. Columns you add are never written.
- **Agent address fallback.** Alerts and the showing-confirmed email go to `AGENT_EMAIL`, else the script's user, else the Gmail account itself.
- **Run housekeeping:**
  - At most `MAX_AI_EMAILS_PER_RUN` emails reach the AI per run.
  - The `processed` tab is pruned to 14 days once a day.

### Fixed
- **A1.** Portal leads were filed under the no-reply sender and drafted to it.
- **A2.** Already-handled mail could crowd new mail out of the 20-message scan.
- **B1.** A long quoted thread could overflow the `conversation_history` cell. It's replaced by a summary capped at 1,000 characters.
- **B6.** With a blank active user, your own mail could be treated as a lead. Your addresses now also come from the Gmail profile. With no address known at all, nothing is processed and the run reports why.
- **B10.** Lead text could be read by Sheets as a formula or a number.
- **B17.** Several or no candidate contacts went to a guessed address. They now go to review.
- **Found in step b:**
  - A Gmail message id made only of digits would be stored as a number and lose precision. That email would then be handled again every run, with a duplicate draft each time. Ids are now stored as text.
  - An older lead sheet already 26 columns wide couldn't get new headers. Columns are now added first.

### Known issues
- **Filter rate below target.** The rules filter 18 of 26 synthetic non-leads (69%; the target is 80%, plan 03 §10). The rest are emails people wrote (family, a classmate, a shift swap, a loan officer, a photographer, a store receipt, a calendar invite). Only the AI can tell those from a lead, so each costs one small AI call. `BLOCK_SENDERS` (for example your family's and school's domains) removes most of them.
- **The eval numbers are optimistic.** The rules and the corpus were written together, and the portal formats are guesses. Re-check on real, redacted samples before quoting any number.
- **Extractor prompt.** The changed prompt has only been tested against the mock. It needs the real-model eval before it sees real mail.
- **Unconfirmed Gmail details** (step c):
  - Whether history records carry label ids. The code doesn't rely on it.
  - What `GmailApp.getMessageById` does for a deleted message. The code retries it, then parks it with an alert.
  - The exact error text for history Gmail no longer has. A different text would stop intake, with an alert each hour, until the code is updated.
  - That a draft's thread is kept when it's sent.
- **Phone-only leads** aren't saved to the sheet. They go to review, with the phone number in the alert.
- **Duplicate drafts after a failed send.** If the showing-confirmed email to you fails after the draft was saved, the email is retried and drafted again. This also happened in 1.0.0.
- From alpha.1, still open:
  - B8 (step h);
  - B15 and `storeApiKey()` needing a Sheets UI (step c);
  - `filePushOrder` (step g);
  - `oauthScopes` (step c);
  - system prompts below the prompt-cache minimum (a cost step).

## [2.0.0-alpha.1] — 2026-12-05

v2 step a: safety layer and test harness. No new features; the bot drafts
the same replies as before.

### Added
- `Guard.gs`:
  - **Daily spending cap.** Token usage from every response is priced and added to a per-day ledger in Script Properties. `DAILY_CAP_USD` defaults to $1.00. Prices for the current models are from Anthropic's pricing page; unknown models are priced high, so the cap only gets stricter.
  - **Kill switch.** `pauseAutoMyMail()`, `resumeAutoMyMail()`, `showGuardStatus()`.
  - **Circuit breaker.** 5 AI errors in a row pause AutoMyMail.
  - **Attempt counter.** An email or follow-up is tried at most 3 runs, then parked.
  - **Alert emails** to the agent, throttled per kind.
  - **270-second run budget.**
- Gmail label `AutoMyMail/needs-review` for emails AutoMyMail gave up on.
- Local test harness. Run `node test/run.js` / `npm test`:
  - 26 characterization tests
  - 29 guard and error-classification tests
  - 19 fault-injection scenarios through `runCheck()`

  All use synthetic data and a mock of Apps Script.
- `.claspignore`, so `clasp push` sends only `*.gs` and `appsscript.json`.
- `package.json` (scripts only; no dependencies).

### Changed
- **Read/unread state is never touched** (A5). Before, every scanned email was marked read.
- **No silent drops** (A3). A failed AI call or draft no longer marks the email processed. Each email now ends up one of three ways:
  - **handled:** drafted, or skipped as not needing a reply;
  - **waiting for the next run:** after a temporary failure, the cap, a pause, or the time budget;
  - **parked:** labeled, marked processed, and the agent alerted.
- `Claude.gs` sorts API failures:
  - 401/403/404 or a missing key: pause and alert.
  - 408/409/429/5xx/529 or a network error: one retry after 2–8 s (honors `Retry-After`), then wait for the next run.
  - Other 4xx: this email's problem.

  Text is read from `text` content blocks only. `stop_reason: "refusal"` is handled.
- The extractor throws on unusable output (bad JSON, cut off by `max_tokens`, no `intent`) instead of returning `null`. Before, `null` was treated like "unrelated".
- The stale-lead pass:
  - skips leads with no thread instead of paying for a draft it can't save;
  - gives up with an alert after 3 failures instead of re-billing every run (A4).
- `runCheck()` takes a script lock (B2). Errors outside a single email (e.g., a missing sheet tab) now send an alert instead of only being logged.
- `times_proposed` is set only after the proposal draft is saved, so a failed draft is retried as a proposal.
- **Behavior change:** a temporary API problem alerts only if it lasts (the breaker after 5 errors in a row, or a parked email after 3 runs), not on the first blip.

### Fixed
- A7: `draft.getId()` on the plain Draft resource the Advanced Gmail service returns. The code now uses `draft.id`. Before, the crash skipped the "showing confirmed" email to the agent. (The mock models the documented REST shape; confirm once on a throwaway Apps Script project.)
- README claims that are no longer true: "free", "every email is marked processed whether it succeeded or threw", and the parity harness that isn't in the repo.

### Known issues (next steps in the plan)
- **A1, step b.** Portal leads are keyed on the no-reply sender: they merge into one row, and drafts go to the portal address. Don't run on portal leads yet.
- **A2, step b.** The 20-message scan counts already-processed mail, so new email can be starved on a busy inbox.
- **A4, step b.** Every inbox email still costs one small classification call; the rule-based filter comes in step b. The cap bounds it.
- **B6, step b.** If the script can't see the account's own address, the agent's own sent mail can be treated as a lead. Set `AGENT_EMAIL`.
- **B10, step b.** Extracted text is written to the sheet unescaped (formula injection).
- **B8, step h.** An empty calendar still marks a lead "times proposed".
- **B1, step b.** A long quoted thread can overflow the 50,000-character `conversation_history` cell. That lead's later emails are now parked with an alert instead of dropped silently.
- **B15, step c.** `Setup.gs` self-tests still write to the real sheet and spend API money.
- **Step g.** Apps Script runs each file's top-level code in project file order. `Voice.gs` must come before `Drafting.gs` and `CalendarMatcher.gs`. Pushing with clasp needs a `filePushOrder`. Not yet checked on a live project.
- **Step c.** With explicit `oauthScopes`, `installTriggers()` may also need the `script.scriptapp` scope. **UNVERIFIED.**

## [1.0.0] — before 2026-12-05

Apps Script port of the Python prototype: Haiku extraction, Sonnet drafting,
Sheets lead memory, calendar slot proposals, stale-lead check-ins. Baseline
before v2 work.
