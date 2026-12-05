# 00 — Executive summary (read this first)

> **New here or lost?** Read [`START_HERE.md`](START_HERE.md) first: the whole plan as plain, numbered steps (updated Dec 5 after steps a and b were built).

Written Fri Dec 4, 2026. Plan window: now → Sun May 30, 2027. School comes first. Kill rule **K12**: AutoMyMail drops to 0 hours before the scholarship's 6-credit minimum is ever at risk.

## The plan in one paragraph
- **Path A (finish over winter break):**
  - Dec 11: buy a 63-hour course (~$165) and file the DBPR application ($62.75).
  - Dec 12–15: fingerprints.
  - Jan 9: finish the course.
  - Sat Feb 6: take the state exam ($57.75). The fallback date is Mar 20, the Saturday of spring break.
  - Feb 19: choose a broker. No broker gets picked without **written** approval of AutoMyMail as an outside business.
- **AutoMyMail (fix before selling):**
  - Mar 14: make the v2 core reliable and measurable on synthetic data (≈52 h).
  - Mar 15–28: prove it with a 14-day clean run on a dedicated test Gmail.
  - Late March: one attorney consult.
  - Then sell a free "Lead Response Audit" to Orlando agents outside your future office, converting to founding pilots.

Honest odds:
- First paying client by May 21: about 30–40%.
- Three clients with tracked ROI by May 30: about 10–15%. **August is the real target** (`04`).

## What I found that you should know
1. **The code doesn't do what the summary says.** These are reproduced on a mock (`node docs/plan/audit_repro/audit_repro.js` → 15/15):
   - Portal leads (Zillow and similar) are keyed on the **no-reply sender**. They get one shared Leads row, and drafts go back to the portal address (`Code.gs:85`, `LeadDB.gs:68-76`).
   - The 20-message cap counts **already-processed** mail, so new leads can be starved.
   - Any API error marks the email processed. **The lead is silently lost** (`Code.gs:156-162`).
   - It marks **every** inbox email read.
   - Nothing caps spend or alerts you.
   - Follow-ups fire only after times were proposed, and only once.
   - There's no parity harness for the "20 checks" (`02`).
2. **Activation costs break the $1,000 budget.** The license itself is ~$335–450 and fits. Becoming an active REALTOR® with Stellar MLS is about $1,200–1,300 more (2026 ORRA schedule), plus a May 20 MLS renewal and broker fees (`01` §4.4).
3. **Spring time is the binding constraint.** About 5 h/week of AutoMyMail time is exactly the v2 core. I cut calendar booking to opt-in, cut voice learning, SMS, auto-send and Outlook, and replaced the operator view with a heartbeat (`03` §2).

## The 5 decisions you need to make

| # | Decision | My recommendation | Decide by |
|---|---|---|---|
| 1 | **Activation timing.** (A) Fund ~$1,300 + broker fees in late Feb (outside the budget). (B) Hold the license inactive and activate ~May 24. (C) A broker without REALTOR® membership, if MLS access is possible (**UNVERIFIED**). | **B**, unless a broker fronts costs. Eight weeks of 10 h/week agent work isn't worth ~$1,300 plus a second MLS bill on May 20. | Fri Feb 12 (K7) |
| 2 | **Brokerage priority.** Training/mentor-heavy (e.g., Bear Team, KW, Coldwell Banker) vs lowest-fee (e.g., CRR, Agent Plus, La Rosa). | **Training and a named investor mentor.** At 0–3 deals a year, fixed monthly fees hurt more than the split, so favor low fixed cost **plus** training. Written AutoMyMail approval is a pass/fail gate (`01` §4). | Fri Feb 19 (K6) |
| 3 | **Who AutoMyMail is for in 2027 H1.** Sell to other agents (after M5 is clean, the broker approves, and the attorney consult) vs keep it personal or a portfolio project. | **Sell, but outside your own office first**, and only after all three gates. Treat any May revenue as a bonus. | Sun Mar 28, before outreach |
| 4 | **Approve the narrowed v2 scope** and say **"go"** on step a (Guard: cap, kill switch, error classes, no markRead, lock, alerts; plus the Node test harness). | **Approve.** Step a is ~14 h and fixes the lost-lead and runaway-cost risks. Nothing else matters until it's done. | Sun Dec 13 (keeps week 2 on plan) |
| 5 | **API key and pricing.** Your Anthropic org with a per-client workspace and spend limit, founding price **$99 setup + $39/mo** flat. Or: the client's own key and/or different pricing. | **Your org, flat pricing, never per-lead or per-deal** until the attorney answers A1/A2 (`06`). Allow the client's own key if a broker requires it. | Before the first pilot (~wk 19) |

### Decisions recorded (Sat Dec 5, 2026)
1. **Option B.** Pass the exam in February, keep the license inactive, and activate the week of May 24.
2. Brokerage: **training plus a named investor mentor, with low fixed monthly costs.** Written AutoMyMail approval is required.
3. **Sell AutoMyMail outside your own office first,** and only after the clean 14-day run, broker approval, and the attorney consult.
4. **Approved.** This is the go for step a.
5. **Your Anthropic org with a spend limit per client, flat $99 + $39/mo founding price.** No per-lead or per-deal pricing.

## Next 7 days (Fri Dec 4 – Fri Dec 11; finals run to Dec 10, so keep these small)

| When | Do | Time | Cost | Done when |
|---|---|---|---|---|
| Fri–Sun Dec 4–6 | Read this page, then `01` §1–4 and `04` weeks 1–9. Reply with your 5 decisions and the `06` "You" answers C1–C4, C10, C11. | 1.5 h | $0 | Reply sent |
| Sat Dec 5 | Email ORRA (membership@orlandorealtors.org): 2027 join schedule by month, the May 20 Stellar renewal amount, any new-licensee discount (`06`). | 10 min | $0 | Email sent |
| Sun Dec 6 | Calendar: put named course blocks of ~25 h/week from Dec 12 to Jan 10 around lifeguard shifts. | 20 min | $0 | Blocks visible, ≥ 22 h/week |
| Mon Dec 7 | Re-check today's price on the Colibri/Gold Coast and AceableAgent pages (they change). Pick one. | 15 min | $0 | Choice written down |
| Thu Dec 10 after your last final, or Fri Dec 11 | Look the school up on DBPR's "Verify a License," then buy the course. Create the DBPR online account. Submit the **RE 1 sales associate application**. | 1 h | ~$165 + $62.75 | DBPR confirmation email and application number |
| Same day | Book a Livescan appointment for Dec 12–15 with an FDLE-registered vendor. Prints go **after** the application (DBPR checklist, `01` §1 step 3). | 15 min | $50–90 (**UNVERIFIED**, the vendor sets it) | Appointment confirmation |
| By Sun Dec 13 | Tell me **go / no-go** on step a. | 1 min | $0 | Message sent |

Total for these days: ~3.5 h, ~$280–320 committed (inside budget).

## How the two paths connect (full analysis in `04` Part 3)
- **Your own first user:** only once the license is active, the broker has approved in writing (including the mailbox and AI processing), and every draft carries a compliant brokerage signature. Your investor leads come from DMs and forms, so your own numbers prove reliability, not portal ROI.
- **Selling in your own office:** your broker decides whether it's allowed. Even if it is, do it **later**. Get two outside case studies first.
- **Legal friction:** whether flat software fees from other licensees are OK under §475.42(1)(d), RESPA, consumer-data handling, and advertising rules. These are questions for the attorney (`06` A1–A12), not answers from me.
- **Build before licensing:** everything on synthetic data. **After:** dogfood it, add the investor profile, build real portal parsers from your own redacted mail.

## The files
- `01` License steps, brokerages, templates
- `02` Code audit (A/B/C findings + repro)
- `03` v2 spec and done criteria
- `04` Week-by-week roadmap, M1–M8, kill rules K1–K13
- `05` Go-to-market
- `06` Questions for the attorney, brokers and you
- `07` Every source, with access method

Claims I couldn't verify are marked **UNVERIFIED** where they appear.
