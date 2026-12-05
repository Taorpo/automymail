# Changelog

All notable changes to AutoMyMail. Versions follow [semver](https://semver.org/).
`2.0.0` ships when the v2 plan is complete (`docs/plan/03_automymail_v2_spec.md` §9);
until then each build step is an alpha. Audit IDs (A1, B2, …) refer to
`docs/plan/02_automymail_audit.md`.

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
