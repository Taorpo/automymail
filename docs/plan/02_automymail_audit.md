# 02 — AutoMyMail audit (as a product someone would pay for)

Audited: every file at commit `f8f1bfe` (`Code.gs`, `Claude.gs`, `Extractor.gs`, `LeadDB.gs`, `Drafting.gs`, `CalendarMatcher.gs`, `Voice.gs`, `Setup.gs`, `appsscript.json`, `README.md`). About 1,090 lines of `.gs`.
Method: read every line, then reproduced each suspected defect against the **real `.gs` source** in Node, using a thin Apps Script mock and synthetic data only. No real inbox, no network, no API key.

```
node docs/plan/audit_repro/audit_repro.js     # -> 15/15 reproduced
```

The harness (`docs/plan/audit_repro/mock.js`, `audit_repro.js`) is the seed of the v2 test suite (see `03`). Where this document cites "Repro #n", that is the n-th check in that script's output.

---

## Verdict

**It's a working demo, not a product. Don't sell it in this state.** Three things would hurt a paying client in the first week:

1. **Portal leads, the main lead source for most solo agents, are filed under the portal's no-reply address.** Every Zillow-style lead merges into one "lead," and the draft goes to the no-reply address. (A1)
2. **It loses mail silently.** It skips new leads when the inbox is busy (A2). It drops leads when the API errors (A3). It marks every inbox email read, including the client's personal mail (A5). Nobody is told when any of this happens (B4).
3. **The credit-burn problem from the Python version is not "impossible."** There's no pre-filter, no daily cap, and no kill switch. A stuck follow-up still re-bills Sonnet every 10 minutes, about 144 calls a day per stuck lead (A4).

The good news: the design instincts are right. It writes drafts, never sends to leads. Plain code picks the slots. Profile merging is careful. The listing-status rule is explicit. Every failure above is fixable within the Apps Script architecture. None of them requires a rewrite.

### Where the code contradicts your summary (trust the code)

| Your summary said | The code actually does | Evidence |
|---|---|---|
| "Scans unread or last-2-days, up to 20 threads" | Up to 20 threads **and** a hard cap of 20 *messages*, applied **before** dropping already-processed ones. Old processed messages crowd out new leads. | `Code.gs:43`, `Code.gs:47`, `Code.gs:80` (Repro #2a, #2b) |
| "Keyed by sender email" | True, and that is exactly the bug: the key is the `From` address, and the extractor never sees `From`, `Reply-To` or `Subject`, only the body. | `Code.gs:85`, `Code.gs:103` |
| "Extractor treats no-reply senders as unrelated" | The prompt *tells* it to, but it never sees the sender, so the rule can't fire on the address. If you pass the sender in v2 without changing the rule, it **will** start dropping every portal lead. | `Extractor.gs:50-57`, `Code.gs:103` |
| "Nudges leads who haven't confirmed after 2 days" | Only leads who were **already sent times**, and only **once**. A new lead who never answers the first draft never gets a follow-up. | `LeadDB.gs:214-232`, `Code.gs:173-186` |
| "Only writes drafts and never sends anything to a lead" | True for leads. But it **marks every inbox email read** (personal mail too) and **sends** email to the agent. | `Code.gs:62-70`, `Drafting.gs:142-150` |
| "A 20-check parity harness" | Not in the repo (README:46 claims it). You told me it's lost. Rebuilding it is part of M4. | `README.md:46` |
| Setup: "run storeApiKey()" | `Browser.inputBox` is usable only inside a Google Spreadsheet ([Browser class docs](https://developers.google.com/apps-script/reference/base/browser)), and the README tells you to make a **standalone** project. Following the README fails. | `Setup.gs:40`, `README.md:60` (Repro #13) |
| "Runs free" | Apps Script is free. Every inbox email costs a Haiku call, and every lead email costs a Sonnet call. | `Code.gs:103`, `README.md:64,81` |

---

## Grades by file

| File | Grade | One-line reason |
|---|---|---|
| `Code.gs` (orchestration) | **D** | Three blockers live here: wrong lead key, cap counted before dedupe, and errors swallowed everywhere. |
| `Claude.gs` (API wrapper) | **C-** | Clean and small. But it retries non-retriable errors, has no cost tracking, uses superseded models, and its prompt cache silently does nothing. |
| `Extractor.gs` | **C** | Good field definitions. It sees only the body, the no-reply rule conflicts with the core use case, and failures turn into silent drops. |
| `LeadDB.gs` | **C** | The merge rules are careful and tested. But leads are keyed on the wrong field, history grows unbounded in one cell, and lead-supplied text can become a live spreadsheet formula. |
| `Drafting.gs` | **C** | The prompts are decent. There's no signature (an advertising-rule problem), headers aren't encoded for non-ASCII, and the agent alert leaves out the confirmed time. |
| `CalendarMatcher.gs` | **C+** | Code picks the slots, which is the right principle. But "Unavailable" events are proposed, blocks already in progress are proposed, and negation is ignored. |
| `Voice.gs` | **B-** | Specific and human. Missing: fair-housing guardrails, language handling, and a signature rule. |
| `Setup.gs` | **D** | A client can't do setup. Key storage is broken for standalone projects, and the "self-tests" write to the real sheet and spend real API money. |
| `appsscript.json` | **B-** | The scopes are close to minimal for what it does. The time zone is hardcoded, and the restricted `gmail.modify` scope shapes the distribution decision (see `03`). |
| `README.md` | **C** | Clear. Three claims contradict the code (see the table above). |

---

## Findings

Severity: **Blocker** means don't sell or ship with it. **Important** means fix it in v2 core. **Polish** means fix it when convenient.
Effort is focused hours for you, with tests included, using the harness that already exists.

### Blockers

| ID | Finding | Evidence | Fix | Effort |
|---|---|---|---|---|
| **A1** | **Portal and form leads are filed under the wrong contact.** The lead key is the `From` address. Portal notifications come from a shared no-reply sender, so every portal lead merges into one row, later leads overwrite earlier fields (Winter Park became Lake Nona in the repro), and the draft is addressed to the no-reply address. The extractor gets only the body (no From, Reply-To or Subject), so it can't recover the real contact or the property address that portals put in the subject. | `Code.gs:85`, `Code.gs:103`, `Code.gs:140-141`, `LeadDB.gs:68-76`; conflicting prompt rule `Extractor.gs:50-57`. Repro #1: one row keyed `leads-noreply@portal.example`, both drafts `To: leads-noreply@portal.example`. | Add a **contact-resolution step before extraction**. In order: a known-source parser (per portal), then the `Reply-To` header, then a contact block in the body ("Name/Email/Phone"), then a Claude fallback with structured output. Key the lead on the resolved contact and store `source`. Replace the prompt's no-reply rule with a **code-level allowlist of lead-source senders**. Pass `from`, `reply_to`, `subject` and the body (quoted text stripped) to the extractor. If no contact is found, mark it `needs_review` and never draft. | 10–14 h (+ fixtures, see `03` §Evals) |
| **A2** | **New mail gets starved.** `GmailApp.search(..., 0, 20)` returns 20 threads, then every message of every thread is pushed until 20 messages total, *before* processed ones are skipped. A long thread or a busy 2-day window fills the 20 slots with already-processed mail, so new messages are never reached. | `Code.gs:43`, `Code.gs:47`, `Code.gs:80`. Repro #2a: the 21st message of a thread was never processed (0 API calls in 2 runs). Repro #2b: a new lead in the 5th-most-recent thread was never seen over 3 runs. | Filter processed messages **before** applying any cap. Page through search results. Cap *new* messages per run (e.g. 15) and carry the rest to the next run. v2: use Gmail `history.list` incremental sync with a full-sync fallback ([Gmail sync guide](https://developers.google.com/workspace/gmail/api/guides/sync)). | 4–6 h |
| **A3** | **API failures drop leads silently.** If extraction fails (bad key, retired model → 404, 429 twice, a `max_tokens`-truncated JSON, a refusal), the function returns `null`. That is treated like "unrelated": the email is marked processed and **marked read**, no draft, no alert. Any error in the drafting path is caught, logged, and the email is still marked processed. `runCheck` swallows everything, so Google's built-in trigger-failure emails never fire either. | `Extractor.gs:73-84`, `Code.gs:108-111`, `Code.gs:156-162`, `Code.gs:189-199`, `Claude.gs:47-49`. Repro #14: model 404 → processed=1, marked read=true, alerts=0. | Classify errors. **Retriable** (429, 5xx/529, network): exponential backoff, hard limit of 3 tries across runs, then `needs_review`. **Non-retriable** (400/401/403/404): trip the kill switch and alert immediately. Never mark a message processed unless it was handled or explicitly parked with a visible Gmail label (`AutoMyMail/needs-review`) and an alert. | 6–8 h |
| **A4** | **Credit burn is still possible.** (1) Every inbox email gets a Haiku call; there's no rule filter first, so spend scales with inbox volume. (2) There's no daily cap and no kill switch. (3) The stale-lead loop calls Sonnet **before** creating the draft. If draft creation throws, `markFollowUpSent` never runs, the rest of the batch aborts, and the next run re-bills the same lead. | `Code.gs:79-103`, `Code.gs:173-184`, `Claude.gs:28-65`. Repro #7: 6 Sonnet calls per hour for one stuck lead, about 144/day, no alert. Repro #3: personal mail cost a Haiku call each. | A **Guard** module that runs before every API call: a daily cost ledger estimated from `usage` in each response, a configurable daily cap (default $1/day), a per-lead and per-message attempt counter (max 3), a circuit breaker after N consecutive API errors, and a `PAUSED` kill-switch property. As a second layer, set an Anthropic Console **workspace spend limit**: when hit, the API returns 400 ([Workspaces docs](https://platform.claude.com/docs/en/manage-claude/workspaces)). Plus the pre-API filter (see `03` capability 2). | 6–8 h |
| **A5** | **It marks every inbox email read**, including the client's personal mail and newsletters. For a paying client this is a trust-breaking side effect: they lose unread state on mail the tool has nothing to do with. | `Code.gs:62-70` (`finishEmail_` calls `markRead()` unconditionally). Repro #3: both personal emails were marked read. | Stop touching read state. Apply an `AutoMyMail/seen` label (or keep the processed state in the log only). Touch only messages that are leads. | 1–2 h |
| **A6** | **Drafts have no signature and no brokerage name.** The prompt explicitly says "no name." Rule 61J2-10.025(1) requires all real estate advertising to include the licensed brokerage name, and (3)(a) says that on the Internet the name must be adjacent to the point-of-contact information ([FREC printable law book, p. 64](https://www2.myfloridalicense.com/servop/testing/documents/FREC_printable_LawBook.pdf)). Whether a reply email counts as "advertising" is a legal question (see `06` Q-A3). Design for "yes." | `Drafting.gs:47-48` | Append the signature **in code** from the config (agent name as registered, brokerage licensed name, phone/email adjacent), never by the model. Add a validator that refuses to save a draft without it. | 2–3 h |
| **A7** | **Probable crash right after a draft is saved.** `draft.getId()` is called on the object returned by the Advanced Gmail service. That object is a plain API resource, so `.id` is the documented field. **UNVERIFIED** whether `.getId()` exists. If it throws, the "showing confirmed" alert to the agent (lines 147-155) **never runs**, and the error is swallowed. | `Code.gs:142`, `Drafting.gs:110` | Use `draft.id`. Verify on a throwaway test project in 10 minutes before v2 work starts. My mock returns both, so it did not exercise this path. | 0.5 h |
| **A8** | **No event log, so no proof of value.** Nothing records what happened, when, or for which lead. You can't show a client a single number. | No such module exists. The only persistent state is `leads` + `processed` (`Setup.gs:25-32`). | An append-only `Events` tab (schema in `03`), plus Sent-folder detection to see when the agent actually replied. | 6–8 h |

### Important

| ID | Finding | Evidence | Fix | Effort |
|---|---|---|---|---|
| **B1** | **`conversation_history` grows forever in one cell.** Each email body, including quoted history, is appended to a JSON array in a single cell. A chatty lead hits the per-cell limit around email #12, after which **every later email from that lead fails** (and, per A3, silently). These are your hottest leads. The full history is also sent to Sonnet on every draft, so cost grows per lead. | `LeadDB.gs:173-174`, `LeadDB.gs:93`, `Drafting.gs:52`. Repro #6: the write first throws at email #12. The 50,000-character cell limit is widely reported and is the text of the Apps Script error; Google's help page states it only for Excel conversion ([Drive file limits](https://support.google.com/drive/answer/37603)). **UNVERIFIED** as a documented native limit, but the failure mode is real at some size. | Strip quoted text. Keep a short rolling summary plus the last 3 messages, truncated to 2,000 characters each. Move bodies to nowhere: they're already in Gmail. | 3–4 h |
| **B2** | **No lock, so runs can overlap.** A manual run during a trigger run, or two triggers close together, can process the same email twice and create duplicate drafts. | `Code.gs:72` (no `LockService`) | `LockService.getScriptLock().tryLock(0)`; if not acquired, exit ([LockService docs](https://developers.google.com/apps-script/reference/lock/lock-service)). | 0.5 h |
| **B3** | **Quotas and the time limit aren't managed.** Consumer Gmail accounts get **90 min/day** of total trigger runtime (Workspace: 6 hr) and **6 min per execution** ([Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas)). A 10-minute trigger is 144 runs/day, so the average run must stay under about 37 s on a consumer account. One busy run (20 emails × 2 model calls) can take minutes. A run killed at 6 minutes after a draft is saved but before `finishEmail_` will draft again on the next run. | `Setup.gs:55`, `Code.gs:79-163` | A time budget (stop starting new work at 4.5 min), a per-run cap on *new* messages with carry-over, idempotency (check the event log for `draft_created` on this message before drafting), and the cheap filter (A4) to keep runs short. | 2–3 h |
| **B4** | **Nobody finds out when it breaks.** All errors go to `Logger.log`. There's no heartbeat and no alert. | `Code.gs:156-159`, `Code.gs:189-199` | Throttled alert email to the agent and the operator on non-retriable errors, a cap hit, or the kill switch. The daily digest doubles as a heartbeat. An operator heartbeat carries counts only (see `03`). | 3–4 h |
| **B5** | **Single tenant, and setup happens in the script editor.** Identity comes from `AGENT_EMAIL` or `Session.getActiveUser()`. The calendar is the default calendar. The voice is generic. Follow-up timing (2 days), the scan window (14 days) and the time zone are hardcoded. The key prompt fails in a standalone project. A client can't install this. | `Code.gs:73-74`, `Drafting.gs:143-144`, `CalendarMatcher.gs:59-62`, `LeadDB.gs:215`, `Setup.gs:40`, `appsscript.json` (`timeZone`) | A `Config` tab plus a **Sheet-bound** script with a custom menu (Setup / Pause / Resume / Run self-check). Setup validates the config and refuses to start if a required field (like the signature) is missing. | 6–8 h |
| **B6** | **The agent's own messages can become "leads."** Inbox threads include the agent's own replies. They're skipped only if the address exactly equals `AGENT_EMAIL` or `getActiveUser()`. A blank active user (possible in some trigger contexts, **UNVERIFIED** for this setup) or replies sent from an alias or brokerage address get classified and drafted. | `Code.gs:73-74`, `Code.gs:85-93`. Repro #10: with a blank active user, one draft was addressed to the agent and 2 API calls were made. | Skip any message carrying Gmail's `SENT` label (Advanced Gmail `labelIds`), plus a configured alias list. | 1–2 h |
| **B7** | **Wrong showing times can be proposed.** The substring `"available"` matches "**Un**available - dentist" and "Not available (closing)". Blocks already in progress are proposed. Whole multi-hour blocks are offered instead of showing slots. Only the default calendar is read. The preference matcher ignores negation: "not weekends, evenings work" requires a weekend and falls back to Saturday. | `CalendarMatcher.gs:62-65`, `CalendarMatcher.gs:104-108`. Repro #4: three proposed, two were "unavailable" events, one had already started. Repro #5: Saturday proposed. | Exact-token match on a configured keyword, with "unavailable / not available / busy" excluded. Require `start ≥ now + 2h`. Slice blocks into configured showing lengths. Configurable calendar ID. Extract availability as **structured enums** (days, part of day, excluded days) instead of keywords in free text. | 4–6 h |
| **B8** | **No open slots still sets `times_proposed=true`.** The lead gets "(none available)" turned into prose by the model, and the agent isn't told. | `Code.gs:126-131`, `CalendarMatcher.gs:125-127`. Repro #8. | If there are no slots, don't set the flag. Draft "what times work for you?" and alert the agent in the digest. | 1 h |
| **B9** | **The "showing confirmed" alert doesn't say which time was confirmed** or what the lead wrote. | `Drafting.gs:114-136`. Repro #9. | Include the matched slot, the lead's latest message (first 500 characters), and a link to the thread. | 1 h |
| **B10** | **Lead-controlled text is written to Sheets raw.** A budget of `=HYPERLINK("https://evil.example","350k")` becomes a live formula. A phone number `+1 407 555 0100` is parsed as a number or formula. That's spreadsheet formula injection from an email anyone can send. | `LeadDB.gs:98`. Repro #11. | Prefix `'` to any string starting with `= + - @`, or set those columns to plain-text format. | 1 h |
| **B11** | **Prompt injection.** Lead email bodies go into prompts without delimiters or instructions to treat them as data. A spammer can try to steer the draft (insert a link, claim a price). Drafts-only limits the damage, but an agent clearing drafts on a phone may send one. | `Extractor.gs:73`, `Drafting.gs:52-53`, `CalendarMatcher.gs:140-141` | Wrap untrusted content in tagged delimiters and tell the model to treat it as data. Add **code validators** on every draft: no URL outside an allowlist, no listing-status claims, slot labels copied exactly, signature present, no em dashes. | 2 h |
| **B12** | **Models are superseded, the cache is a no-op, and the retry is naive.** `claude-haiku-4-5-20251001` and `claude-sonnet-4-6` are still **Active**, not deprecated ([Models overview](https://platform.claude.com/docs/en/about-claude/models/overview)), so nothing is broken today. But Haiku 5.5 costs $0.10/$0.50 per MTok against Haiku 4.5's $1/$5, and Sonnet 5.5 costs $2/$10 against Sonnet 4.6's $3/$15 ([Pricing](https://platform.claude.com/docs/en/about-claude/pricing)). `cache_control` is set on system prompts of about 828 and 872 tokens. Haiku 4.5's minimum cacheable prompt is 4,096 tokens and Sonnet 4.6's is 1,024; below that, the request is "processed without caching, and no error is returned" ([Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)). The retry fires once after a fixed 2 s for **every** error, including 400/401/404. | `Claude.gs:13-14`, `Claude.gs:32`, `Claude.gs:55-64`. Repro #12 (token counts are chars/4 estimates). | Migrate behind the eval gate. **This is not drop-in.** The 5.5 models run adaptive thinking by default, which uses output budget, so today's `max_tokens` of 200–500 would truncate. Use `effort: "low"`, raise `max_tokens`, read content blocks by `type`, handle `stop_reason: "refusal"`, drop prefill and sampling parameters, and use structured outputs for extraction. The 5.5 tokenizer counts about 30% more tokens for the same text (pricing page). On the 5.5 models the cache minimum is 512 tokens, so the existing prompts become cacheable. | 3–4 h + an eval run |
| **B13** | **Non-ASCII headers aren't encoded.** `To:` and `Subject:` are written raw into MIME. Spanish names and subjects ("Información", "Peña") can garble. Orlando has many Spanish-speaking leads (share **UNVERIFIED**). | `Drafting.gs:96-97` | RFC 2047-encode the subject and display names. | 1 h |
| **B14** | **Follow-up coverage is narrow** (see the contradiction table). It also doesn't know whether the agent already followed up by hand. | `LeadDB.gs:214-232`, `Code.gs:173-186` | A cadence driven by the event log (last inbound or outbound, including Sent-folder detection), drafts only, configurable steps (e.g. day 2, 5, 12), stopping on any reply or a do-not-contact label. | 3–4 h |
| **B15** | **The tests touch production and the parity harness is gone.** `testMergeLogic` writes `test-phil-…@example.com` rows into the real leads sheet. `testDraftReply` spends real API money. Results are only logged. | `Setup.gs:84-161`, `README.md:46` | Local Node harness (seeded here) with fixtures and assertions. Production self-tests become a read-only "self-check" (config valid, key present, calendar readable). | Included in `03` M4 |
| **B16** | **Privacy and data handling are undefined.** Full email bodies are kept indefinitely in a Sheet and sent to Anthropic. There's no retention period, no deletion path, and no client-facing disclosure. Anthropic's API docs say prompts and outputs are "not retained by default" except for Covered Models (30 days), and retained data is "never used for model training without your express permission" ([API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)). The models AutoMyMail uses are not Covered Models. | `LeadDB.gs:173-174` | A retention setting (purge stored text after 30 days), a `do-not-process` label, an uninstall guide, and the one-page privacy summary (`05`). | 2–3 h |
| **B17** | **Forwarded leads and multiple leads in one thread are mishandled.** If a teammate or ISA forwards a lead, the forwarder becomes "the lead." One thread containing two people (a spouse cc'd, or two leads in a portal digest) collapses into one profile. | `Code.gs:85`, `LeadDB.gs:68-76` | Forwarded-message parser inside contact resolution. Lead key per resolved contact, not per thread. Digest-style emails with more than one lead go to `needs_review` in v2. | 2–3 h (with A1) |

### Polish

| ID | Finding | Evidence | Fix | Effort |
|---|---|---|---|---|
| C1 | "Never use em dashes" is enforced only by the prompt. | `Voice.gs:26` | Post-process validator: replace `—` and fail the eval if one is found. | 0.5 h |
| C2 | Slot labels show the whole window ("1:00 PM - 5:00 PM"), not a start time. | `CalendarMatcher.gs:83-88` | Covered by B7 slicing. | — |
| C3 | Spanish-language leads get English replies. There's no language field. | `Voice.gs`, `Extractor.gs` | Add `language` to the extraction, a config switch "reply in lead's language," and Spanish fixtures in the eval set. | 1–2 h |
| C4 | `stripMarkdownFence_` is a workaround that structured outputs make unnecessary. | `Claude.gs:72-81` | Remove after migrating to structured outputs. | 0.5 h |
| C5 | README: "free forever," the parity claim, and the `storeApiKey` instructions are wrong. | `README.md:46,60,64,81` | Rewrite with v2. Add `CHANGELOG.md` and version numbers. | 1 h |
| C6 | For a portal lead, the draft is attached to the portal's thread. When sent, it starts a fresh conversation for the lead, and in the agent's Gmail it sits under the portal email. That's confusing, but it works. | `Code.gs:140-141`, `Drafting.gs:108-109` | Decide per source (see `03`). Default: new thread to the lead, with a "Re: {property}" subject. | 1 h |
| C7 | The `ready_to_book` rule needs all 5 fields. Fine for retail buyers, wrong for investor buy-boxes (cash/financing, condition, rehab budget). | `LeadDB.gs:165-171` | Field sets per profile type in the config. Needed if you use it for your own investor clients. | 2 h |
| C8 | Time zone and date labels come from the script time zone. Correct for Orlando, wrong for clients elsewhere. | `appsscript.json`, `CalendarMatcher.gs:83-88` | Config time zone. | 0.5 h |

---

## Prompt quality and edge cases

| Case | What happens now | What v2 must do |
|---|---|---|
| **Invented property facts** | `Voice.gs:27-33` forbids listing-status claims, and that's good. Nothing forbids invented neighborhood, school, HOA, tax or price facts. | Expand the "never say" list (config). Add a code validator for status/price phrases. Eval: zero invented facts across the set. |
| **Fair housing** | No guardrails. A model writing to sound helpful can produce "great family neighborhood," "safe area," or comments about schools and demographics. HUD's advertising rule (24 CFR 100.75) is the reference. Its text is **UNVERIFIED** here because eCFR was unreachable. | Default never-say list (protected classes, "safe," "family-friendly," school-quality claims, demographic descriptions), plus an eval category for it. Ask your broker for the office's fair-housing advertising guidance. |
| **Wrong times** | Slots are chosen in code (good). The model is asked to copy the labels verbatim, but nothing checks that it did. | Validator: every proposed label appears byte-for-byte, and no other date or time appears. Eval: zero wrong times. |
| **One-line email** ("Still available?") | The extractor gets the body only, so the property in the subject is lost. The draft asks generic questions. | The subject and source parser supply `property_reference`. The draft says the agent will confirm status. |
| **Several leads in one thread** | Collapsed into one sender key. | See B17. |
| **Spanish-language lead** | English reply. Subject garbling is possible. | See C3 and B13. |
| **Agent replies by hand partway through** | Not detected. The next inbound produces a draft that ignores what the agent said. Follow-up may nag after the agent already answered. | Sent-folder detection (A8 and B14). Include the agent's last sent message in the drafting context. |
| **Tone** | One generic "busy agent" voice. It reads human. It isn't the client's voice. | A short voice card in the config (see `03`). Learning from sent mail is deferred. |
| **Prompt injection** | Unprotected. | See B11. |

---

## Effort summary

| Bucket | Hours |
|---|---|
| Blockers A1–A8 | 38–52 |
| Important B1–B17 | 37–51 (some overlap with blockers) |
| Polish | 7–9 |
| Evals, fixtures, rebuilt parity harness | 12–16 (see `03`) |
| **v2 core realistic total** | **≈ 70–90 h** |

At about 5 AutoMyMail hours a week during the spring semester, **that is the whole semester**. This is the central time conflict, and it's why `03` cuts scope hard and `04` puts it second to the license.
