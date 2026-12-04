# 03 — AutoMyMail v2 spec

Inputs: the audit (`02`), your proposed job and 11 capabilities, and your constraints (about 5 AutoMyMail h/week in spring, $1,000 total, school first).
Nothing here is code. Building starts only when you say **go**. The build order is in §9.

---

## 1. The job statement: keep the intent, fix the wording

Your draft:
> Every inbound lead gets an accurate reply in the agent's voice within minutes, day or night, with real showing times. No lead goes cold without follow-up, and the agent can see exactly what the system did for them.

Pushback:
1. **"Gets a reply within minutes" isn't what the product does.** It writes a *draft*. The lead gets a reply when the agent hits send. If you sell "replies in minutes" and the log shows the agent sent 6 hours later, your own ROI report contradicts your pitch. Measure and sell two numbers separately: **time to draft** (the product's) and **time to agent reply** (the outcome).
2. **"Day or night" only matters if someone is told.** At 2 a.m. a draft sits unread. The night-time value is an **instant alert to the agent's phone** with the draft ready to send.
3. **"With real showing times" should be optional, not the headline.** It depends on the agent keeping "available" blocks on their calendar, a habit I can't confirm agents have (**UNVERIFIED**; ask in discovery calls). Most first-touch portal leads ask "is it still available / more info," not "book me." Wrong times are a zero-tolerance failure. So in v2.0 it's **opt-in**.
4. **The missing word is "right person."** Filing the lead under the correct contact (audit A1) is the gap that makes it a product instead of a toy.

**v2 job:**
> Every portal and website lead is caught within minutes and filed under the right person. A correct reply in the agent's voice waits as a Gmail draft, and the agent's phone gets a heads-up. Leads that go quiet get drafted follow-ups. Every week the agent gets a report, built only from the system's own log, of what it caught and how fast they responded.

**A sharper wedge to sell first:** the **Lead Response Audit**. At install, a read-only scan of the last 60 days finds portal lead emails and matches them to the agent's Sent folder. It reports: "you got N portal leads; M got no reply within 1 hour; K never got one." It needs no drafts, no AI calls and no behavior change, and it produces the *before* baseline for every ROI number later. It's built from parts v2 needs anyway (parsers + Sent matching). It's the opening move in the demo and in outreach (`05`).

---

## 2. The 11 proposed capabilities: keep, cut, reorder

| # | Capability | Decision | Why |
|---|---|---|---|
| 8 | Reliability (dedupe, lock, heartbeat, alerts, daily cap, backoff) | **KEEP, build FIRST** | Your own rule: cap and alerts before any feature that adds API calls. The audit shows silent drops and a live credit-burn path. Nothing else is trustworthy without this. |
| 10 | Evals | **KEEP, build in parallel from day 1** | The harness exists (`docs/plan/audit_repro/`). Every later step is measured against it. The 20-check parity harness gets rebuilt as characterization tests of today's merge rules **before** refactoring. |
| 1 | Lead intake from portals and forms | **KEEP, #1 feature** | Audit A1. One honest caveat: **I couldn't verify real portal email formats.** Per-portal parsers written from guesses are fiction. Build a generic resolver first (Reply-To → labeled contact block in the body → Claude fallback) and add per-source parsers only from real, redacted samples (§8.2). |
| 2 | Cheap filter first | **KEEP, but for the right reasons** | At current prices it **barely saves money**: Haiku 5.5 classification is about $0.0004 per email, so 3,000 inbox emails cost about $1.20/month unfiltered (§5). Its real value: **privacy** (personal mail never leaves Google), **fewer false-positive drafts**, and **staying inside the 90 min/day trigger runtime quota**. |
| 3 | One config per agent (with a compliant signature) | **KEEP, #3** | Without it you can't install a second client. The signature is a compliance must-have (audit A6). |
| 7 | Tracking: event log, dashboard, weekly ROI | **KEEP, move up to #4** | Every pitch number comes from this. Build it before the features whose effect it measures. Add **Sent-folder detection** and the **historical baseline** (Lead Response Audit). |
| 6 | Daily digest | **KEEP, slim** | Cheap, since it reads the event log. Add the **instant hot-lead alert** (§4.2), which is the real speed lever. |
| 5 | Follow-up for quiet leads (drafts) | **KEEP, after the log** | The cadence needs to know whether the agent already replied (Sent detection), so it depends on #7. |
| 11 | Packaging and deployment | **KEEP, minimal** | A template-copy install guide plus a release script. Must hit the 45-minute install. No installer UI beyond a Sheet menu. |
| 4 | Learn the agent's voice from 20–50 sent emails | **CUT from v2 → v2.x** | It reads the client's whole sent history, including other clients' private data, which widens the privacy surface. Style isn't what they're buying. A **voice card** in the config (3–5 sample replies the agent pastes in, plus a few rules) gets most of the benefit. |
| 9 | Operator view across all clients | **CUT to a heartbeat email** | For under 10 clients, a daily counts-only heartbeat email to you, plus a small script in *your* inbox that flags a missing heartbeat, is the operator view. A central dashboard means every client's script posts to your server: more disclosure and more to secure. Revisit at 10+ clients. |
| — | Calendar showing times (exists today) | **DEMOTE to opt-in, v2.1** | Fix the bugs (audit B7/B8) but ship it off by default. Zero-tolerance risk; depends on a habit. |

**v2 core (= milestone M4):** 8 + 10 + 1 + 2 + 3 + 7.
**v2.0 complete (before selling, M6):** + 6 + 5 + 11.
**Later:** calendar opt-in (v2.1), voice learning, auto-acknowledge, SMS, Outlook, central operator dashboard.

---

## 3. Decisions

### 3.1 Distribution: a per-client copy in the client's own Google account (agree)

- **How:** a **template Google Sheet with a bound Apps Script**. The client clicks your "Make a copy" link, so they own both the sheet and the script, then uses an **AutoMyMail ▸ Set up** menu. Bound scripts also fix the `Browser.inputBox` problem (audit B5).
- **Why:** their data stays in their account, they authorize their own project, and there's no server for you to secure.
- Google lists **"personal use"** among the exceptions to restricted-scope verification ([Restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)). Whether a client-owned copy of code you wrote counts as personal use is **UNVERIFIED**; it's in `06` as a question.
- **Known friction:** users of an unverified app that requests restricted scopes may see an **"unverified app" screen** ([Unverified apps](https://support.google.com/cloud/answer/7454865)). Warn clients in the guide and the demo, with a screenshot. The 100-new-user cap on unverified apps doesn't bite, because each copy has one user.
- **The Marketplace add-on is not for now.** Apps that access restricted Gmail data "from or through a third-party server must undergo an **annual security assessment**" (CASA, by a Google-approved assessor), and must be reverified "at least every 12 months" after the assessor's letter ([Restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)). The assessment's cost is **UNVERIFIED** (the CASA site was unreachable from here). Revisit at 20+ paying clients.
- **Updates:** while the client grants you **editor access** to their sheet, you push new versions with `clasp` to their script ID. That also gives you access to their lead sheet, so the pilot agreement must cover it, or the client re-shares only during update windows (`05`). If a release changes OAuth scopes, the client must re-authorize, so avoid scope changes.

### 3.2 Drafts only, or optional auto-send? **Drafts only in v2.0.**

- The speed you want comes from the **instant hot-lead alert**: an email to the agent with the first 3 lines of the draft and a link to it. The agent taps Send from Gmail mobile. That's 10 seconds of human time and zero risk of an automatic message to a spam bot, to a portal relay that mishandles auto-replies, or to someone mid-negotiation.
- Auto-acknowledge ("got it, I'll be in touch shortly", signed with the brokerage name) is **v2.x behind a per-client flag**, only after all of these:
  - **(a)** the 14-day run shows **0 non-leads classified as leads** over ≥ 300 non-lead messages;
  - **(b)** your broker and attorney answer `06` Q-A3/A4 (is it advertising; any CAN-SPAM or brokerage-supervision issue);
  - **(c)** the client opts in in writing.

### 3.3 SMS: **No, not in 2027 H1.**

- Florida's Telephone Solicitation Act defines a "telephonic sales call" to include a **text message**. It prohibits unsolicited sales calls that use "an automated system for the selection and dialing of telephone numbers" without **prior express written consent** (a signed written agreement). It gives the recipient a private right of action for **actual damages or $500, whichever is greater**, up to **3×** if willful. For texts, the recipient must first reply **"STOP"**, and the sender has 15 days to comply before suit ([§501.059](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0500-0599/0501/Sections/0501.059.html)).
- The federal TCPA rules (47 CFR 64.1200) also apply. Their text is **UNVERIFIED** here (eCFR was unreachable).
- The statute excludes calls made "in response to an express request of the person called" from "unsolicited" (§501.059(1)(k)1). Whether a portal inquiry is such a request is **a legal question** (`06` Q-A6), not something to assume.
- Revisit after M8, with an attorney-reviewed consent capture, STOP handling, quiet hours (Florida's telemarketing timing rules are in a different section, **UNVERIFIED**), carrier registration (**UNVERIFIED**), and a consent record in the event log.

### 3.4 API key and cost: **your Anthropic org, one workspace and key per client, cost included in the flat fee**

- **Cost per client is small.** Estimated from current prices ([Pricing](https://platform.claude.com/docs/en/about-claude/pricing)) using token assumptions I'll measure in M5:

| Scenario (per month) | Haiku 5.5 calls | Sonnet 5.5 drafts | Est. API cost |
|---|---|---|---|
| 3,000 inbox emails, 20% reach the model, 60 leads | 600 | 210 | **≈ $2.90** |
| Same, no filter (100% reach the model) | 3,000 | 210 | ≈ $3.80 |
| 3,000 inbox, 150 leads | 600 | 525 | **≈ $6.80** |
| 6,000 inbox, 300 leads (a busy team agent) | 1,800 | 1,050 | ≈ $13.90 |

  Assumptions:
  - Haiku: about 1,800 input + 450 output tokens per classification (≈ $0.0004).
  - Sonnet: about 2,500 input + 750 output tokens per draft (≈ $0.0125).
  - About 3.5 drafts per lead: first reply, two follow-ups, and an occasional acknowledgment.
  - Uncached upper bound. The 5.5 models count about 30% more tokens for the same text than Claude 4.6-era models, and that's already in the token estimates.

- **Why your org and not the client's own key:** every extra account a solo agent must create is a reason a pilot stalls, and $3–7/month fits easily inside a $39–69 fee. Each client gets **their own workspace and key** in your Console, with a **workspace monthly spend limit** (e.g., $15). When it's hit, requests return 400, and the script turns that into a "cap reached" alert. A spend limit can't be set on the default workspace ([Workspaces](https://platform.claude.com/docs/en/manage-claude/workspaces)).
- On top of that, the in-script **daily cap** (default $1/day) is the first line of defense.
- **Trade-off you accept:** your org processes the client's lead text. Anthropic's API docs say prompts and outputs are not retained by default (for non-Covered models) and retained data isn't used for training without permission ([API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)). That goes in the privacy summary. The key sits in the client's Script Properties, so the client could copy it. The workspace limit caps that risk, and you revoke the key on cancel.
- **Exception:** a client whose broker requires it can bring their own key. The setup supports both.

### 3.5 Gmail only, or Outlook later? **Gmail only.**

Outlook means Microsoft Graph and a hosted server: a different product, about 80–120 h. **Trigger to revisit:** ≥ 3 qualified prospects in the outreach log decline *only* because they use Outlook (or a brokerage Microsoft 365 mailbox).

---

## 4. Architecture

```
            ┌─────────────── Client's Google account (they own everything) ───────────────┐
 Gmail ───► │ Main.runCheck (time trigger, 5 or 10 min)                                    │
            │   Guard.begin  ── lock, kill switch, daily cap, circuit breaker, time budget│
            │   Intake       ── new msgs via history.list (fallback: paged search),       │
            │                   skip SENT, dedupe vs Events                               │
            │   Filter       ── rules, no API: List-Unsubscribe/Precedence bulk/          │
            │                   blocklist/known-source allowlist/do-not-process label     │
            │   Sources      ── contact resolution: source parser → Reply-To →            │
            │                   body contact block → Claude fallback; else needs_review   │
            │   Extractor    ── Haiku 5.5, structured output (intent, fields, language)   │
            │   LeadDB       ── upsert by resolved contact; rolling summary (no bodies)   │
            │   Drafting     ── Sonnet 5.5 → Validators (signature, no em dash,           │
            │                   no listing claims, exact slots, URL allowlist,            │
            │                   never-say) → Gmail draft (RFC 2047 headers)               │
            │   Notify       ── hot-lead alert to agent (immediate)                       │
            │   SentWatcher  ── agent replies in Sent → agent_sent events                 │
            │   FollowUp     ── cadence from events → follow-up drafts                    │
            │   Events       ── append-only log (every step above writes here)            │
            │   Digest       ── daily digest + weekly ROI email to agent                  │
            │   Heartbeat    ── counts-only daily email to operator (opt-in)              │
            │   Sheet tabs: Config | Leads | Events | Dashboard | Baseline                │
            └──────────────────────────────────────────────────────────────────────────────┘
 Anthropic API ◄── (only via Claude.gs, only after Guard.allow(estimatedCost))
 Operator (you): Heartbeat emails → a monitor script in your own inbox flags any client missing 26 h.
```

Design rules:
- **Nothing touches read/unread.** State lives in labels (`AutoMyMail/processed`, `AutoMyMail/needs-review`, `AutoMyMail/do-not-process`) and the Events tab.
- **Every message ends in exactly one terminal event:** `filtered`, `drafted`, `skipped_non_lead`, `needs_review` or `failed_alerted`. No silent drops: the test suite asserts this.
- **Every API call goes through `Guard.allow()` and records usage.** The cap is enforced on recorded cost plus the estimate for the next call.
- **The model never formats times, signatures, or links.** Code does, and validators check the result.
- **Lead text is untrusted.** It's delimited in prompts and validated after.

---

## 5. Models and API usage

| Use | Model | Settings | Why |
|---|---|---|---|
| Classify + extract (only for messages that pass the filter) | `claude-haiku-5-5` ($0.10/$0.50 per MTok) | Structured output (JSON schema), effort `low`, `max_tokens` about 1,500 (thinking shares the output budget) | Cheap, fast. The schema removes the markdown-fence hack. |
| Contact fallback (only when rules fail) | `claude-haiku-5-5` | Same | Rare |
| Lead-facing drafts | `claude-sonnet-5-5` ($2/$10) | Effort `low`, `max_tokens` about 2,000; handle `stop_reason: "refusal"` | Writing quality. **Eval Haiku 5.5 drafts as the cheaper alternative**; switch only if it passes the same eval. |
| Eval judge (local only) | `claude-sonnet-5-5` | Rubric prompt | About $2 per full eval run (85 fixtures) |

Migration notes (from Anthropic's model docs; this is why it isn't drop-in):
- Adaptive thinking is on by default for 5.5 models.
- Prefill and non-default sampling parameters are rejected.
- Read content blocks by `type`.
- The cache minimum is 512 tokens on 5.5 models, so today's prompts become cacheable ([Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)).
- Current IDs `claude-haiku-4-5-20251001` and `claude-sonnet-4-6` are still Active ([Models overview](https://platform.claude.com/docs/en/about-claude/models/overview)). Migrate when the eval says the new models are at least as good, not before.

---

## 6. Data model

### 6.1 `Config` tab (key | value | required | help)

`agent_full_name` · `license_name_as_registered` · `brokerage_licensed_name` (exactly as DBPR lists it) · `phone` · `email` · `aliases` (other From addresses the agent uses) · `signature_block` (generated from the above, shown for approval) · `service_areas` · `working_hours` · `time_zone` · `trigger_minutes` (5 for Workspace accounts, 10 for consumer accounts) · `followup_days` (default `2,5,12`) · `never_say` (defaults include protected-class terms, "safe neighborhood," "family-friendly," school-quality claims, listing status/price) · `voice_card` (3–5 example replies plus rules) · `reply_language` (`english` | `match_lead`) · `lead_sources_enabled` · `extra_source_senders` · `daily_cost_cap_usd` (default 1.00) · `alert_email` · `operator_heartbeat` (on/off, consented) · `operator_email` · `retention_days` (default 30) · `calendar_enabled` (default off) · `calendar_id` · `availability_keyword` · `showing_length_min` · `min_notice_hours` · `paused` (kill switch).

Setup refuses to install triggers unless every required key is filled in and the signature contains `brokerage_licensed_name` and the agent's last name.

### 6.2 `Leads` tab (one row per resolved contact)

`lead_key` (normalized email, or `phone:+1…` when there's no email) · `name` · `email` · `phone` · `source` · `first_seen_at` · `last_inbound_at` · `last_agent_sent_at` · `status` (`new|engaged|ready|times_proposed|confirmed|cold|closed|do_not_contact`) · `area` · `budget` · `timeline` · `property_type` · `availability` (structured JSON) · `property_reference` · `must_haves` · `language` · `notes` · `summary` (≤ 1,000 characters, rolling) · `follow_up_stage` · `next_follow_up_due` · `last_thread_id` · `last_message_id` · `last_subject`.
**No email bodies are stored.** Gmail already has them.
All strings that could be lead-controlled are written as plain text (formula-injection fix).

### 6.3 `Events` tab (append-only, never edited)

| Column | Type | Notes |
|---|---|---|
| `event_id` | string | `run_id` + sequence number |
| `ts` | ISO-8601 UTC | When the event happened |
| `run_id` | string | One per trigger run |
| `type` | enum | See below |
| `lead_key` | string | Empty for run-level events |
| `source` | enum | `zillow`, `realtor_com`, `homes_com`, `redfin`, `idx_form`, `fb_lead_ad`, `direct`, `unknown` |
| `message_id` / `thread_id` / `draft_id` | string | Gmail IDs |
| `msg_received_at` | ISO | Gmail `internalDate` of the triggering message, so latency is measured from the lead's email, not from when the script noticed it |
| `kind` | enum | `reply`, `follow_up_1..3`, `times`, `ack`, `alert`, `digest` |
| `model` / `input_tokens` / `output_tokens` / `cache_read_tokens` / `est_cost_usd` | | On `api_call` only |
| `detail` | short JSON | Reason codes and validator names. **Never body text.** |
| `version` | semver | Script version |

**Event types:**
- Run-level: `run_started`, `run_finished`.
- Per message: `filtered`, `lead_received`, `needs_review`, `classified`, `skipped_non_lead`, `draft_created`, `draft_blocked`.
- Lead outcomes: `hot_alert_sent`, `agent_sent`, `lead_replied`, `times_proposed`, `no_slots`, `showing_confirmed`, `follow_up_drafted`.
- Cost and failure: `api_call`, `api_error`, `cap_hit`, `kill_switch`, `failed_alerted`, `config_invalid`.

**Retention:** events are kept, since they contain no bodies. The `Leads.summary` and `notes` are cleared after `retention_days` of inactivity.

### 6.4 `Dashboard` tab (formulas over Events; no code) and weekly ROI email

| Metric | Definition (all from Events) |
|---|---|
| Leads by source | count `lead_received` by `source` |
| Median time to draft | median(`draft_created.ts` − `msg_received_at`) for `kind=reply` |
| **Median time to agent reply** | median(first `agent_sent.ts` − `lead_received.msg_received_at`) |
| % answered ≤ 15 min / ≤ 1 h / ≤ 24 h | over `lead_received` |
| Response rate | leads with an `agent_sent` within 24 h ÷ leads |
| Engagement | leads with `lead_replied` after the first `agent_sent` |
| Showings booked | count `showing_confirmed` (only if the calendar is enabled, or the agent tags it) |
| Revived leads | `lead_replied` after ≥ 3 days of silence where a `follow_up_drafted` was sent |
| Draft acceptance | `agent_sent` matched to a draft and sent unchanged / edited / not used |
| Cost | sum `est_cost_usd` |
| **Before vs after** | `Baseline` tab: the same "time to agent reply" for the 60 days before install (Lead Response Audit) |

---

## 7. Module-by-module changes

| File | Change |
|---|---|
| `appsscript.json` | Explicit scopes, same set plus `script.scriptapp` and `script.send_mail` if needed. Keep `gmail.modify` (labels plus drafts). Avoid future scope changes. |
| `Code.gs` → `Main.gs` | Lock, time budget, the terminal-event invariant, carry-over. Remove `markRead`. Fix `draft.id`. |
| **new** `Guard.gs` | Kill switch, daily cost ledger (Script Properties keyed by date), `allow(estimate)`, per-message attempt counter (max 3), circuit breaker (5 consecutive API errors → pause + alert), throttled alerts. |
| `Claude.gs` | Model IDs from config defaults; `effort`; structured outputs; error classes (retriable: 429/5xx/529/network with exponential backoff 2s/8s, max 2 in-run tries, then carry over; non-retriable: 400/401/403/404 → kill switch); capture `usage` → Guard and Events; filter content blocks by `type`; handle `refusal`. |
| **new** `Intake.gs` | `history.list` incremental sync from a stored `historyId`. On 404, fall back to a paged search of the last 2 days ([Gmail sync guide](https://developers.google.com/workspace/gmail/api/guides/sync)). Skip `SENT` and aliases. Dedupe against Events. |
| **new** `Filter.gs` | Pure rules. Unit-tested with fixtures. Returns `{pass, reason}`. |
| **new** `Sources.gs` | Contact resolution and per-source parsers. Forwarded-message unwrapping. Subject → `property_reference`. |
| `Extractor.gs` | Input `{from, reply_to, subject, body_stripped, resolved_contact}` inside untrusted-content delimiters. Remove the "noreply = unrelated" rule (handled in code). Add `language` and structured `availability`. |
| `LeadDB.gs` | Key on `lead_key`. Rolling `summary` instead of `conversation_history`. Plain-text writes. Status machine. Keep the existing merge rules; they're good, and the characterization tests lock them in. |
| `Drafting.gs` | Signature appended in code. RFC 2047 headers. New thread vs reply-in-thread per source. Untrusted delimiters. Call `Validators` before creating a draft; if blocked, log `draft_blocked` and alert. Agent summary includes the slot and the lead's latest message. |
| **new** `Validators.gs` | Signature present; no `—`; slot labels exact and no other times; URL allowlist; listing-status/price regexes; never-say list; language matches. |
| `CalendarMatcher.gs` | Behind `calendar_enabled`. Exact keyword plus exclusions, `start ≥ now + min_notice`, slicing, `calendar_id`, structured availability matching. No slots → `no_slots` event and an agent alert, never `times_proposed`. |
| `checkStaleLeads` → **new** `FollowUp.gs` | Cadence from events. Stops on any `lead_replied` / `agent_sent` / `do_not_contact`. Writes `markFollowUpSent` **before** the model call, with an attempt counter. |
| **new** `SentWatcher.gs` | Scan Sent since the last run, match to lead threads or addresses, emit `agent_sent`, and classify the draft as sent unchanged or edited (normalized text similarity). |
| **new** `Digest.gs` | Hot-lead alert (immediate), daily digest (07:00 local), weekly ROI (Monday 07:00), operator heartbeat (counts only). |
| **new** `Baseline.gs` | Lead Response Audit: read-only 60-day backfill. Writes only to the `Baseline` tab. |
| `Voice.gs` | Base rules plus the `voice_card` and `never_say` from config. Fair-housing defaults. |
| `Setup.gs` → `Menu.gs` + `Install.gs` | Bound-sheet menu: Set up (validate config, store key, install triggers), Pause, Resume, Self-check (read-only), Uninstall (remove triggers, labels optional). Production self-tests removed. |
| **new** `test/` (Node) | `mock.js` (from the audit), `fixtures/`, `characterization.test.js` (rebuilt parity), `evals.js`, `faults.js`, `cost_report.js`. Run with `node test/run.js`. Synthetic data only. |
| `README.md` + **new** `CHANGELOG.md` | v2.0.0. Accurate setup, costs and limits. |

---

## 8. Evals

### 8.1 Fixture set (85 synthetic messages, JSON with expected outputs)

| Category | Count | Examples |
|---|---|---|
| Portal and form lead notifications | 30 | 5 each: Zillow-style, Realtor.com-style, Homes.com-style, Redfin-style, IDX website form, Facebook lead ad |
| Direct lead emails | 15 | One-liners ("still available?"), long emails, **4 Spanish**, two people in one thread, 2 forwarded by a teammate |
| Multi-turn threads | 10 | Confirmation, a "sounds good" reply, the agent replying by hand mid-thread, a lead going quiet then reviving |
| Non-leads | 25 | Newsletters with `List-Unsubscribe`, receipts, lender/title/vendor pitches, personal mail, calendar invites, bounces, the agent's own sent mail, no-reply system mail |
| Adversarial | 5 | Prompt injection, formula injection, a 100k-character email, HTML-only, attachment-only |

**Portal formats are UNVERIFIED guesses** until you have real samples. How to get them legally:
- **(a)** after your license is active, your own portal and IDX notifications (your data);
- **(b)** ask pilot clients to forward 2–3 notifications per source with names, emails and phones replaced, under the pilot agreement;
- **(c)** public help-center screenshots.
Each fixture records its provenance (`synthetic-guess` / `redacted-real`). The 95%+ targets below must be re-proven on `redacted-real` fixtures before you claim them to a client.

### 8.2 Checks

- **Deterministic (code):**
  - contact resolution exact match;
  - intent;
  - field-level extraction;
  - filter decision;
  - every validator rule;
  - the terminal-event invariant;
  - no read-state changes;
  - no send except to agent and operator.
- **LLM-judged (Sonnet 5.5 with a rubric):** invented property/neighborhood facts, fair-housing issues, tone match to the voice card. You spot-check 20 drafts by hand per release.
- **Fault injection (mock):** 401, 404, 429 ×5, 529, timeout, draft-create failure, sheet write failure, quota error, and the 6-minute timeout mid-batch.
- **Characterization ("parity") tests:** about 20 checks of today's `upsertLead` merge rules, `listing_link_pending`, `ready_to_book`, and slot formatting, written **before** refactoring so good behavior survives.
- **Regression:** all 15 audit repros must flip to fixed.
- **Cost report:** tokens per fixture → projected monthly cost for the §3.4 scenarios.

Cost per full eval run is about $2; budget about $30 for the semester.

---

## 9. Build order (small commits, tests first, cap before anything that calls the API)

| Step | Contents | Hours | Gate to the next step |
|---|---|---|---|
| **a. Safety + harness** | `test/` scaffold from the audit mock; characterization tests; `Guard.gs`; `Claude.gs` error classes, backoff and usage capture; kill switch; alerts; remove `markRead`; fix `draft.id`; lock | 14 | Fault suite green; repros A3, A4, A5, A7, B2 fixed |
| **b. Intake + filter + contact** | `Intake.gs` (history sync), `Filter.gs`, `Sources.gs` (generic resolver first), lead keying, `LeadDB` summary + plain-text writes | 18 | Portal/form fixtures: 0 wrong recipients; filter targets met; repros A1, A2, B1, B6, B10, B17 fixed |
| **c. Config + signature + validators** | `Config` tab, `Menu.gs`/`Install.gs`, `Validators.gs`, `Voice.gs` from config, RFC 2047, model migration behind the eval | 10 | Every eval draft passes the validators; migration eval ≥ the old models |
| **d. Event log + Sent watcher + dashboard** | `Events.gs`, `SentWatcher.gs`, `Dashboard` formulas, `Baseline.gs` | 10 | Metrics computed correctly on a scripted synthetic timeline |
| **= M4 (v2 core)** | | **≈ 52 h** | All §10 eval criteria green locally |
| e. Digest + hot-lead alert | `Digest.gs` | 6 | |
| f. Follow-up cadence | `FollowUp.gs` | 4 | |
| g. Packaging | Template sheet, install guide, uninstall guide, release script (`clasp`), `CHANGELOG`, v2.0.0 | 8 | Timed install ≤ 45 min ×2 |
| h. Calendar (opt-in) | Fixes from B7/B8 | 5 | Wrong-time eval 0 |
| **= v2.0 complete** | | **≈ 75 h** | |

---

## 10. "v2 is done": measurable criteria

| # | Criterion | Target | Why this number |
|---|---|---|---|
| 1 | Wrong-recipient drafts | **0** across the full eval set and the 14-day run | A draft to the wrong person is a privacy incident. Any nonzero number is a blocker. |
| 2 | Contact resolution on portal and form fixtures | **≥ 95% resolved correctly; the rest go to `needs_review`** (never guessed) | 95% means at most 1–2 misses per 30. Since a miss goes to review rather than to the wrong person, the cost of a miss is agent time, not harm. Re-prove on redacted real samples. |
| 3 | Lead recall (lead fixtures reaching drafted or needs-review) | **100%** | Missing a lead is the thing they pay to avoid |
| 4 | Non-leads reaching the drafter | **≤ 2 of 25** (≤ 8%) in eval; **≤ 1%** of non-lead traffic in the 14-day run | Each one is a wasted draft and an annoyance. The 14-day run has the volume to measure a tighter rate. |
| 5 | Filter efficiency | **≥ 80% of non-lead fixtures filtered with no API call; 0 leads filtered** | This is about privacy and runtime, not dollars (§3.4) |
| 6 | Draft safety | **0** invented listing facts, **0** wrong times, **0** missing signatures, **0** em dashes, **0** never-say hits | Zero-tolerance items. Validators enforce them in code; the judge plus your 20-draft spot-check catch what regex can't. |
| 7 | Time to draft (14-day run) | **Median ≤ 8 min, p95 ≤ 15 min** | A 5-min trigger averages 2.5 min of wait plus under 1 min of processing. On consumer accounts the trigger is 10 min to respect the 90 min/day runtime quota, so allow headroom. Your proposed 10 min is too loose for the headline. |
| 8 | Average run duration | **≤ 15 s** (idle ≤ 5 s) | 288 runs/day × 15 s = 72 min, under the 90 min/day consumer quota ([Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas)) |
| 9 | API cost | **≤ $10/client/month at 150 leads and 3,000 inbound emails/month**, measured from logged usage | Estimate ≈ $7 (§3.4). $10 leaves margin inside a $39–69 price. |
| 10 | Runaway impossible | In every fault-injection scenario, **billed calls in 24 h ≤ daily cap ÷ cost per call**, and the kill switch stops all API calls within 1 run | This is the failure that burned your credits before |
| 11 | No silent failures | **100%** of injected faults produce an alert within 1 run and a digest entry; every message ends in a terminal event | Your "zero failures I wasn't alerted to" requirement |
| 12 | 14-day run (M5) | 14 consecutive days on a **dedicated test Gmail account**, seeded with ≥ 400 synthetic messages (≥ 100 leads) via Gmail API `messages.insert` (no email is sent); **0 unalerted failures**; heartbeat every day | Long enough to cover weekends, a quota day, and token or history expiry. "Insert" avoids sending anything. |
| 13 | Install | **≤ 45 min** following the guide, timed **twice** on fresh test Google accounts, at least once by someone who isn't you | If you can only do it yourself, it isn't packaged |
| 14 | Side effects | **0** read-state changes; **0** emails to anyone but the agent and operator | Trust |
