# 04 — Integrated roadmap: Dec 4, 2026 → May 30, 2027

Two lanes, **L = License/Agent** and **A = AutoMyMail**. **School is fixed and wins every conflict.**
★ = critical path. $ = cash out of your $1,000. **Activation costs (REALTOR® dues + Stellar MLS + brokerage fees) are tracked separately** because they don't fit in $1,000 (see `01` §4.4 and Decision 1).

## Assumptions

| Item | Value | Source |
|---|---|---|
| Winter break | Fri Dec 11 – Sun Jan 10, about 25 h/week | You; [UCF Fall 2026](https://calendar.ucf.edu/2026/fall) / [Spring 2027](https://calendar.ucf.edu/2027/spring) |
| Spring semester | Jan 11 – Apr 26 (finals Apr 28 – May 4), about 10 h/week | You; UCF calendar |
| Spring break | Week of Mar 15. I assume 20 h; **confirm** (lifeguard shifts?) | UCF calendar; `06` C-section |
| Summer from May 10 | I assume 15 h/week; **confirm** | `06` C-section |
| AutoMyMail coding starts | Only after you say **go**. This plan assumes go by Dec 14. | Your rule |
| **Decided Dec 5** | **Option B** (activate ~May 24). Go on steps a and b given; both built Dec 5 (`2.0.0-alpha.1`, `alpha.2`, see `CHANGELOG.md`), ahead of the week-by-week plan below. Claude writes the code; your lane-A hours go to reviewing, running the tests, and deploying to the test account. | `00` decisions |

## Milestones

| ID | Milestone | Target | Fallback | Honest odds |
|---|---|---|---|---|
| **M1** | Course I done (end-of-course exam passed) | **Sat Jan 9** | Sat Jan 30 | High if break hours hold |
| **M2** | State exam passed | **Sat Feb 6** | Sat Mar 20 (spring break) | About 50–70% on the first try *with* the prep plan; the state average is 48% (`01`) |
| **M3** | Broker chosen and license active | Broker chosen **Fri Feb 19**. Active **~Mon Mar 1 (Option A, funded)** or **~Mon May 24 (Option B)** | — | Depends on Decision 1 |
| **M4** | v2 core passing evals (intake, filter, config, event log, cost and failure guards) | **Sun Mar 14** | Sun Apr 4 | Medium. About 52 h of work in about 9 weeks of spring time. |
| **M5** | 14-day clean run on a dedicated test Gmail | **Mar 15 – Sun Mar 28** | Apr 4 – Apr 17 | Medium |
| **M6** | Sales kit done (with real screenshots from the test account) | **Sun Mar 28** | Apr 4 | High (drafts are already in `05`) |
| **M7** | First paying client | **Fri May 21** | Jul 2027 | **About 30–40%** by May 21. I'd plan for summer. |
| **M8** | 3 paying clients with tracked ROI | **Sun May 30** | **Aug 2027** | **About 10–15% by May 30.** Tracked ROI needs 2–4 weeks of each client's log, so May is very unlikely. Treat May 30 as a stretch goal and August as the real target. |

---

## Week by week

| Wk | Dates | Lane L (license/agent) | Lane A (AutoMyMail) | Hours L / A | $ (cum.) | Exit criterion |
|---|---|---|---|---|---|---|
| 1 | Fri Dec 4 – Sun Dec 13 · **finals to Dec 10** | Dec 10–11: buy the course ★, **submit DBPR RE 1** ★, book Livescan. Dec 12–13: **fingerprints** ★, course units 1–2. | Read `00`, answer the 5 decisions, say go / no-go | 8 / 1 | ~$300 (course ~$165 + $62.75 + prints ~$70) | Application number, fingerprint receipt, course 10% done |
| 2 | Dec 14 – 20 | Course to ~45% ★ | Step a: move the harness to `test/`, write characterization ("parity") tests | 22 / 3 | ~$300 | Course ≥ 45%; parity tests green on the current code |
| 3 | Dec 21 – 27 (holidays) | Course to ~65% ★ | — | 15 / 0 | ~$300 | **Kill rule K1 check** (course ≥ 50%) |
| 4 | Dec 28 – Jan 3 | Course lessons 100% ★ | Step a: `Guard.gs` skeleton plus the fault-injection tests (written failing) | 22 / 3 | ~$305 (Anthropic credits $5 minimum, [Pricing FAQ](https://platform.claude.com/docs/en/about-claude/pricing)) | All lessons done |
| 5 | Jan 4 – 10 | Review, then the **end-of-course exam** ★ → **M1** | Step a: Guard cap, kill switch, error classes; remove `markRead`; fix `draft.id` | 12 / 7 | ~$305 | **M1.** Fault tests for A3/A4/A5 green. |
| 6 | Jan 11 – 17 · classes start | Exam prep wk 1. **Book the exam** the day eligibility arrives ★. Email ORRA about the 2027 dues schedule. | Step a: finish (lock, alerts, usage capture) | 6 / 4 | ~$365 (exam $57.75) | Exam booked for Feb 6; step a gate passed (`03` §9) |
| 7 | Jan 18 – 24 | Exam prep wk 2. List 8 brokerages and request interviews. | Step b: `Filter.gs` and fixtures | 7 / 3 | ~$365 | Half-exam ≥ 75%; 4 interviews scheduled |
| 8 | Jan 25 – 31 | Exam prep wk 3. **Full timed exam #1** ★ | Step b: `Sources.gs` generic resolver | 7 / 3 | ~$365 | Practice exam ≥ 80% (else **K4**) |
| 9 | Feb 1 – 7 | Exam prep wk 4. **Sat Feb 6: STATE EXAM** ★ → **M2** | — | 10 / 0 | ~$365 | **M2** (pass report; license number issued within 48 h) |
| 10 | Feb 8 – 14 | 2 broker interviews. Check the license expiration date on DBPR and set the post-licensing deadline. **Decision 1 deadline Fri Feb 12.** | Step b: `Intake.gs` history sync, lead keying | 3 / 7 | ~$365 (+$57.75 if retake) | Decision 1 made; interview notes in the scorecard |
| 11 | Feb 15 – 21 | 2 more interviews. **Choose a broker by Fri Feb 19** ★ with **written AutoMyMail approval**. | Step b: finish (`LeadDB` summary, plain-text writes) | 3 / 7 | ~$365 | Broker offer + written approval in hand (else **K6**); step b gate |
| 12 | Feb 22 – 28 | **Option A:** join, broker activates (RE 11), ORRA + Stellar applications. **Option B:** hold the license inactive; join the REIA meetup as a learner. | Step c: `Config` tab, `Menu.gs`, signature, validators | 2 / 8 | Option A: **+~$1,300 activation (outside budget)** | A: DBPR shows **Active** → **M3**. B: broker confirmed for May. |
| 13 | Mar 1 – 7 | A: onboarding, book Stellar/ORRA classes, broker approves templates | Step c: model migration behind evals, RFC 2047 | 3 / 7 | ~$375 (eval runs) | Migration eval ≥ current models |
| 14 | Mar 8 – 14 | A: first 5 investor conversations | Step d: `Events.gs`, `SentWatcher.gs`, Dashboard, `Baseline.gs` → **M4** ★ | 2 / 8 | ~$385 | **M4**: all `03` §10 eval criteria green locally |
| 15 | Mar 15 – 21 · **spring break** | (Exam fallback date Sat Mar 20 if needed.) A: buy boxes and intake form live. | **Start M5**: seed the test Gmail via `messages.insert`, deploy, monitor daily. Step e (digest, hot-lead alert). | 4 / 14 | ~$400 | Run day 7 clean; digest arriving daily |
| 16 | Mar 22 – 28 | A: first buyer agreement target | M5 days 8–14. Step f (follow-up). **Sales kit finalized with real screenshots → M6.** Attorney consult booked (§Legal below). | 3 / 7 | ~$425 (attorney first consult ~$25, **UNVERIFIED** for Orlando's local program) | **M5**: 14 days, 0 unalerted failures (else **K9**). **M6.** |
| 17 | Mar 29 – Apr 4 | A: agent work about 3 h | Step g: template + install guide, timed install #1. **Outreach starts** (25 emails, 7 in person, 5 warm). | 3 / 7 | ~$470 (sending domain + mailbox + CAN-SPAM postal address, about $45; **UNVERIFIED** prices) | Install ≤ 45 min; 37 touches logged |
| 18 | Apr 5 – 11 | A: first offer target | Outreach week 2; demos; first free **Lead Response Audits** | 3 / 7 | ~$470 | 74 touches; ≥ 3 demos |
| 19 | Apr 12 – 18 | — | Outreach week 3; **first pilot installs** (founding tier) | 3 / 7 | ~$480 | ≥ 1 pilot running |
| 20 | Apr 19 – 25 | — | Outreach week 4. **Sun Apr 25: GO / CHANGE / STOP** (`05` §5) ★ | 3 / 7 | ~$480 | Decision recorded (**K10**) |
| 21 | Apr 26 – May 2 · **finals start Apr 28** | Minimum | Pilots run by themselves; answer emails only | 1 / 2 | ~$480 | No incidents |
| 22 | May 3 – 9 · **finals end May 4** | Minimum | Same | 1 / 2 | ~$480 | — |
| 23 | May 10 – 16 · summer | **Post-licensing course** start (~$99–189) | Pilot check-ins; weekly ROI emails reviewed with each pilot; GO → more outreach | 5 / 10 | ~$640 | Each pilot has ≥ 2 weekly reports |
| 24 | May 17 – 23 | Post-licensing | **Convert pilot(s) to paid → M7** (target Fri May 21) | 5 / 10 | ~$640 (+ revenue) | **M7** |
| 25 | May 24 – 30 | **Option B: activate ~May 24** ★ (after the May 20 Stellar renewal) → **M3** | Onboard the next pilots; your own inbox goes live (if active + broker OK) | 6 / 9 | Option B: **+activation (outside budget)** | M3 (B); **M8 check Sun May 30** (**K11**) |

**Total spend inside the $1,000 by May 30:** about $480 without the post-licensing course, about $640 with it. There's about $360 of headroom for one exam retake, an extra exam-prep product, or attorney time. **Activation is about $1,200–1,300 at 2026 ORRA rates, plus the May Stellar renewal and brokerage fees, and isn't covered.**

### Critical path
**License:** course (wk 1–5) → DBPR application and prints (must clear by ~Jan 15) → exam (wk 9) → broker approval (wk 11) → activation (wk 12 or wk 25).
**AutoMyMail:** step a (guards) → b (intake/contact) → d (event log) → M5 run → outreach. The outreach test can't start until M5 is clean. That's your own trust rule, and it's the right one.

### Legal (budget 1 consult before selling)
One 30-minute consult in wk 16, with the `06` attorney questions ranked. The Florida Bar's statewide Lawyer Referral Service offers a first half hour "for no more than $25," but it operates only where there's no local program ([Florida Bar LRS FAQ](https://lrs.floridabar.org/faq)). Orange County has a local bar program with its own rate (**UNVERIFIED**). Paid review of the pilot agreement happens only after a pilot commits.

---

## Kill and pivot rules

| # | By | If | Then |
|---|---|---|---|
| **K1** | Sun Dec 27 | Course < 50% done | Move the exam to Sat Mar 20. AutoMyMail ≤ 2 h/week until M1. |
| **K2** | Sat Jan 9 | End-of-course exam not passed | Retake per the school's policy within 7 days. Exam booking slides 2 weeks. |
| **K3** | Fri Jan 22 | No exam eligibility from DBPR/Pearson | Check the application and fingerprint status in your DBPR account. Fix what's missing. Exam moves to the first date ≥ 10 days after eligibility. |
| **K4** | Sun Jan 31 | Full timed practice exam #1 < 75% | Reschedule to Sat Feb 27. Buy one exam-prep add-on (≤ $60). AutoMyMail ≤ 2 h/week until the exam. |
| **K5** | Sat Mar 20 | Failed the state exam twice | Stop all AutoMyMail **selling** work. Take a livestream review class. Next attempt after finals (May 8–15). |
| **K6** | Fri Feb 19 | No brokerage gives written AutoMyMail approval | (a) Pick the best broker that allows it for **personal use only** and postpone selling to agents until a broker approves, or (b) extend the search 2 weeks. **Never activate without knowing the policy in writing.** |
| **K7** | Fri Feb 12 | Activation money (~$1,300 + broker fees) isn't available without dipping below your emergency savings | **Option B:** hold the license inactive and activate ~May 24 |
| **K8** | Sun Mar 14 | M4 evals failing on wrong-recipient, lead recall, or runaway cost (`03` §10 #1, #3, #10) | Don't start M5. Cut step e/f scope. M5 → Apr 4–17. Outreach shrinks to 2 weeks. |
| **K9** | Sun Mar 28 | Any unalerted failure in the 14-day run | Fix and re-run 7 clean days. **No outreach until clean.** |
| **K10** | Sun Apr 25 | Outreach results | Thresholds in `05` §5: ≥ 10 demos and ≥ 2 pilots → GO. 5–9 demos or < 2 pilots → change the offer (one variable per 2 weeks). < 5 demos, or 5+ audits show a median reply under 15 min → STOP selling to solo agents. |
| **K11** | Sun May 30 | 0 paying clients and < 2 pilots running | Stop selling for the summer. Use AutoMyMail yourself. Decide in August: broker-level Audit, a portfolio project, or shelve. |
| **K12** | Any week | A school deadline or exam needs the hours | AutoMyMail goes to 0 first, license second. Never risk the 6-credit scholarship minimum. |
| **K13** | Any time | Spend reaches $800 before activation | No more AutoMyMail spend except API calls. Outreach uses free tools only. |

---

## How the two paths connect (Part 3)

### You as your own first user: what has to be true
1. **License active, and your broker approves in writing** that you can use AutoMyMail on brokerage client communications, including which mailbox (personal Gmail, or a brokerage Google Workspace account), records retention, and whether client data may go to an AI provider (`06` B-section).
2. **The signature is compliant on every draft:** your name as registered plus the brokerage's licensed name, adjacent to your contact info (61J2-10.025). The config refuses to run without it.
3. **The data is your clients'.** You're sending their messages to Anthropic. Your broker's confidentiality expectations apply. Disclose it in your intake form footer if the broker asks.
4. **Your lead mix doesn't match the product.** Your investor leads come from DMs, forms and calls, not Zillow notifications, and there will be few of them (maybe 5–20 a month). **Your own numbers prove reliability and follow-up discipline, not portal ROI.** The ROI case study has to come from founding clients. Don't pitch your own five leads as proof.
5. **Investor profile fields:** add the buy-box profile type to the config (`02` C7) so drafts ask the right questions (cash/financing, condition, timeline).

### Selling to agents in your own office
- **Allowed?** Only your broker can say. It's a written-policy question (`06` B-section).
- **Smart? Not as the first market.** It's warm, but the downside is big. If it misfires, you're "the new agent who reads our leads," in the place you need goodwill and mentorship. Sell **outside** your brokerage first. Come back to your office with 2 external case studies, through a channel your broker picks (a 10-minute slot at an office meeting).
- **What the broker must approve in writing:**
  1. AutoMyMail as an outside business;
  2. selling to agents at **other** brokerages;
  3. selling to agents **in this office**, and through which channels;
  4. no brokerage claim on the software's IP or revenue;
  5. your own use on brokerage client communications, and which mailbox;
  6. whether, and how, your AutoMyMail materials may mention that you're licensed with them;
  7. that you won't use office rosters, lead data or client lists;
  8. how a conflict is handled if a client agent's lead ever contacts you as an agent.

### Conflicts
- **Time.** About 5 AutoMyMail h/week in spring is the whole v2 core (about 52 h by Mar 14). Any slip in the license lane takes from lane A first (K1, K4, K12).
- **Outside-business policy.** That's a gate in the brokerage scorecard. No written approval means you don't join, or you keep AutoMyMail personal (K6).
- **Credibility.** A new agent selling to veterans is a **weakness** if you sell expertise and a **strength** if you sell a builder's tool with proof. Frame it as: "I'm a CS student who builds software. I'm not coaching you on real estate. Here's your own 60-day response data." The Lead Response Audit carries the credibility, not your résumé.
- **Legal friction (questions for the attorney, `06`):**
  - (a) flat SaaS fees from other licensees vs §475.42(1)(d)'s rule on collecting money "in connection with" brokerage transactions;
  - (b) never anything per-deal, or from lenders or title (RESPA §8);
  - (c) handling other agents' consumer data: confidentiality and non-solicitation;
  - (d) whether your AutoMyMail marketing counts as real estate advertising once you're licensed.

### What to build before vs after licensing
- **Before (now → activation):** everything in M4 and M5, on **synthetic data only**. The Lead Response Audit. The sales kit. Packaging. None of this needs a license or real lead data.
- **After activation, and only with broker approval:**
  - dogfood it on your own inbox;
  - add the investor buy-box profile;
  - build real per-portal parsers from **your own** redacted notifications;
  - sell to agents, outside your office first.
- **Not in this window:** SMS, auto-send, Outlook, voice learning from sent mail, a central operator dashboard.
