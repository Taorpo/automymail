# Start here: your plan, step by step

Written Sat Dec 5, 2026. **If you read one file, read this one.** It tells you what to do, in order, with plain explanations. The other files (`00`–`07`) hold the details and the sources behind them.

How each step is laid out:
- **When**, **Time**, **Cost**, and **Done when** (how you'll know it's finished).
- Tick the boxes as you go.
- Anything marked **UNVERIFIED** is a fact I couldn't confirm. Check it yourself before you rely on it.

---

## Part 1. What this is all about (2-minute version)

You have **two projects**, plus school.

### Project 1: Get your Florida real estate license ("Path A")
**Goal:** be legally allowed to get paid for helping investors buy property.

In Florida, helping someone buy property for pay without an **active** license is a third-degree felony ([§475.42(1)(a)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0400-0499/0475/Sections/0475.42.html)). So the path is:

1. Take a 63-hour online course.
2. Apply to the state and get fingerprinted.
3. Pass the state exam.
4. Join a brokerage, the real estate company you work under. A new agent can't work on their own.
5. Get your license **activated** under that brokerage.

### Project 2: AutoMyMail
**What it is:** your program that runs inside a Google account. Every 10 minutes it reads new email and spots people asking about homes. Then it uses Claude (an AI) to write a reply **draft**. It never sends anything by itself; a person reviews and sends.

**Goal:**
1. Make it reliable.
2. Prove it works with real numbers.
3. Sell it to real estate agents for **$99 setup + $39/month**.

### School comes first
Your scholarship needs at least 6 credits per term. If something has to give, **AutoMyMail goes first, then the license.** Never your classes.

### Who does what
- **License:** this is on you. Winter break (Dec 11 – Jan 10) is your biggest block of free time, so the course happens then.
- **AutoMyMail:** I (Claude) write the code. Your part is small: say "go" for each step, set up two test accounts, and check results.

---

## Part 2. What happened in this chat (what you "just did")

### 1. You asked for a plan, and I wrote 8 files
They're in `docs/plan/`:

| File | What it is | When you need it |
|---|---|---|
| `00_executive_summary.md` | The one-page overview plus your 5 decisions | Already done |
| `01_path_a_license.md` | Every license step, course options, broker interview questions, Facebook/DM templates, what you can't do yet | Phases 1–5 below |
| `02_automymail_audit.md` | What was broken in AutoMyMail's code | Only if you're curious |
| `03_automymail_v2_spec.md` | The technical plan for fixing AutoMyMail | Not needed; that's my job |
| `04_roadmap.md` | The week-by-week schedule for both projects | When you want the full calendar |
| `05_go_to_market.md` | How to sell AutoMyMail (April+) | Late March |
| `06_open_questions.md` | Questions to ask a lawyer, a broker, and you | Broker interviews, attorney call |
| `07_sources.md` | Every link I used | If you doubt a fact |

### 2. I checked AutoMyMail's code and found real problems
The old version:
- **Got Zillow-style leads wrong.** It wrote replies to Zillow's "no-reply" address instead of the buyer, and lumped every Zillow lead into one row.
- **Could miss new emails** on a busy inbox.
- **Lost leads silently.** If the AI hit an error, the email was marked "done" with no reply and no warning.
- **Marked every email in your inbox as read.**
- **Had no limit on AI spending** and no alerts.

### 3. You made 5 decisions on Dec 5

| # | What you chose | What it means in plain words |
|---|---|---|
| 1 | **Option B: keep the license inactive until ~May 24** | See the box below |
| 2 | **A brokerage with training and a mentor, low monthly fees** | You learn from someone experienced, and you don't pay big fixed fees while you're doing 0–3 deals a year. The broker must say **in writing** that you can run AutoMyMail as a side business. |
| 3 | **Sell AutoMyMail to agents outside your own office first** | It avoids being "the new guy selling software to his coworkers" before it's proven. It also waits for 3 green lights (Part 4, step A8). |
| 4 | **Approved the AutoMyMail fix plan** | That was the "go" for coding step a |
| 5 | **AI runs on your Anthropic account, flat price $99 + $39/month** | You pay the AI bill and set a spending limit per client. You never charge per lead or per deal, because that could look like taking a cut of a real estate deal (a question for the lawyer). |

> **What "keep the license inactive" means**
>
> In February you pass the exam and get a license **number**. But until a brokerage "activates" you, you still can't do any paid real estate work.
>
> Activating costs money that doesn't fit your $1,000 budget. You join the Realtor association and the MLS (the shared database of homes for sale). That's about **$1,050–1,500** at the 2026 rates ([ORRA 2026–27 dues PDF](https://www.orlandorealtors.org/clientuploads/Membership/Landing-Page/ORRA-2026-2027-ORRA-Dues-and-Fees.pdf)), plus brokerage fees.
>
> **Why wait until late May:**
> 1. In spring you'd have about 5 hours a week for agent work. Paying ~$1,300 for 8 weeks of that isn't worth it.
> 2. The MLS renews every **May 20**. Join in February and you pay again 3 months later.
> 3. In summer you'll have time to actually work.
>
> **The downside:** no agent income or experience until summer. That's the right trade.

### 4. You said "go" twice, and I rewrote two parts of AutoMyMail
- **Step a (safety):**
  - a **$1/day** AI spending cap;
  - an **off switch**;
  - no email is ever dropped silently: it's handled, retried, or flagged to you;
  - it **never touches read/unread**;
  - it **emails you an alert** when something's wrong.
- **Step b (reading mail correctly):**
  - it finds the **real buyer inside Zillow-type notifications** and addresses the draft to them;
  - when it can't tell who the buyer is, it **asks you instead of guessing**;
  - it **can't miss new mail**;
  - free rules skip newsletters and junk before paying for AI;
  - text from leads is stored safely in the spreadsheet.

**What did NOT happen:**
- Nothing ran on a real inbox, and no email was sent.
- No money was spent, and no API key was used.
- Every test used made-up emails on a fake copy of Google's services that lives on my side.

**Where the work is saved:** on GitHub, in your `taorpo/automymail` repo, on a separate **branch** (a side copy) named `claude/path-a-automymail-plan-n4yyqw`: <https://github.com/taorpo/automymail/tree/claude/path-a-automymail-plan-n4yyqw>. Your main version is unchanged.

### 5. Where AutoMyMail stands now

| Step | What it is (plain) | Status |
|---|---|---|
| a | Safety: spending cap, off switch, alerts, no lost emails | **Done** (Dec 5) |
| b | Read mail correctly: right buyer, no missed mail, free junk filter | **Done** (Dec 5) |
| c | Settings page, checks every draft must pass, first test with the real AI | Next, when you say "go" |
| d | Tracking: counts what happened, so you can prove results | After c |
| e–g | Daily summary email, follow-ups, install guide | Feb–Mar |
| h | Calendar booking (optional) | Later |

You're **about 2 months ahead** of the original schedule, so there's no rush. Don't let AutoMyMail take time from the course.

---

## Part 3. Rules until your license is ACTIVE (late May 2027)

**Don't** (full list in `01` §9):
1. Help anyone find, see, or buy property with any expectation of being paid, including "tip me later."
2. Take any money, deposit, or "finder's fee" from anyone.
3. Post or advertise properties, or "DM me for deals."
4. Call yourself an agent, realtor, or "licensed."
5. Show property, negotiate, or write offers, even as a favor.
6. Have anyone sign anything with you.
7. Run AutoMyMail on anyone else's real emails, or tie its price to a deal.

**You can:**
- take the course, apply, study, and interview brokers;
- go to investor meetups **as a learner**;
- build AutoMyMail on fake data.

Saying "studying for my Florida license" is fine as long as you're not offering services. Exactly where that line is goes to the lawyer (`06` question A5).

---

## Part 4. The step-by-step plan

### PHASE 0: This week (finals until Thu Dec 10). Keep it tiny.

#### Step 0.1: Read this file
- **When:** this weekend · **Time:** 30 min · **Cost:** $0
- [ ] Read Parts 1–4.
- **Done when:** you can explain both projects to a friend in one sentence each.

#### Step 0.2: Check whether the OLD AutoMyMail is running on your Gmail
Why: the old version still has every bug in Part 2 §2. It marks your mail read, can lose emails, and has no spending cap.
- **When:** this weekend · **Time:** 10 min · **Cost:** $0
- [ ] Go to <https://script.google.com> and sign in with the Google account you used before.
- [ ] If there's no AutoMyMail project, you're done: nothing is running.
- [ ] If there is one, open it. Click the **alarm-clock icon (Triggers)** in the left sidebar.
- [ ] If you see a trigger for `runCheck`, open its **⋮** menu and choose **Delete trigger**.
- **Done when:** the Triggers page shows no `runCheck` trigger, or there's no project at all.

#### Step 0.3: Answer 6 quick questions for me
- **When:** whenever you have 10 minutes this week · **Time:** 10 min · **Cost:** $0
- [ ] Reply in chat with your answers to Part 8.
- **Done when:** message sent. (Short answers are fine.)

#### Step 0.4: Finals
- [ ] That's it. Nothing else until your last final.

---

### PHASE 1: Winter break, the course and your application (Thu Dec 10 – Sun Jan 10)

#### Step 1.1: Pick a course provider
- **When:** Mon Dec 7 or right after your last final · **Time:** 15 min · **Cost:** $0
- Every approved school teaches the same state-required material. Pick one of these two:
  - **Colibri / Gold Coast Schools, basic 63-hour course, ~$165.** A Florida school with a live-class fallback if you fall behind. ([HousingWire list](https://www.housingwire.com/articles/best-real-estate-schools-florida/), an affiliate page.)
  - **AceableAgent Basic, ~$179.** Phone-friendly app, 1,000+ practice questions. Good for studying in short bursts on lifeguard breaks. ([AceableAgent](https://www.aceableagent.com/reviews/florida/best-online-real-estate-school/), the vendor's own page.)
- Prices are **UNVERIFIED** at checkout and change weekly. Don't buy a $300+ bundle.
- [ ] Open both sites and check today's price.
- [ ] Pick one and write it down.
- **Done when:** you've written down your choice.

#### Step 1.2: Make sure the school is legit
- **When:** right before you buy · **Time:** 5 min · **Cost:** $0
- [ ] On <https://www.myfloridalicense.com>, use **"Verify a License"** to search the school's name.
- [ ] Confirm it shows an active real estate school permit.
- [ ] Confirm the course page says "Florida Sales Associate Pre-Licensing, 63 hours."
- **Done when:** both check out.

#### Step 1.3: Buy the course
- **When:** Thu Dec 10 (after your last final) or Fri Dec 11 · **Time:** 30 min · **Cost:** ~$165–179
- [ ] Buy the **basic** 63-hour course.
- [ ] Log in once and open the first lesson.
- **Done when:** your login works and the course appears in your account.

#### Step 1.4: Apply to the state (the RE 1 application)
You **don't** need to finish the course first. Apply now so the paperwork is done by the time you're ready for the exam.
- **When:** Fri Dec 11 · **Time:** 1 h · **Cost:** **$62.75** ([RE 1 form](https://www2.myfloridalicense.com/re/documents/DBPR_RE_1_Sales_Associate_Application.pdf))
- [ ] Create an account at <https://www.myfloridalicense.com>.
- [ ] Start the **Real Estate Sales Associate** application (RE 1) and fill in every section.
- [ ] Answer any criminal-history questions **completely and truthfully**.
- [ ] Pay the fee.
- [ ] Screenshot the confirmation page and save the confirmation email.
- **Done when:** you have an **application number** in your account.

#### Step 1.5: Get fingerprinted ("Livescan")
Do this **after** step 1.4. The state says the application should come before the prints ([DBPR checklist](https://www.myfloridalicense.com/CheckListDetail.asp?SID=&xactCode=1010&clientCode=2501&XACT_DEFN_ID=744)).
- **When:** Sat Dec 12 – Tue Dec 15 · **Time:** 1.5 h including travel · **Cost:** ~$50–90 (**UNVERIFIED**; each vendor sets its price)
- [ ] Open the DBPR checklist link above. Follow its fingerprint instructions to find an approved Livescan vendor and learn what to tell them.
- [ ] Book an appointment.
- [ ] Go, and bring your photo ID.
- [ ] Keep the receipt. It has a transaction ID.
- **Done when:** you have the receipt. About a week later, your DBPR account should show your prints were received. (Results take up to 5 days, per the checklist.)

#### Step 1.6: Block study time in your calendar
- **When:** Sun Dec 13 · **Time:** 20 min · **Cost:** $0
- [ ] Put named "Real estate course" blocks around your lifeguard shifts: about **25 hours a week** from Dec 14 to Jan 9, and about 15 the week of Christmas.
- **Done when:** the blocks are in your calendar and add up to at least 22 h/week (15 for Christmas week).

#### Step 1.7: Do the course
- **When:** Dec 11 – Jan 9 · **Time:** ~65–75 h total · **Cost:** $0 more
- Weekly targets:

| By | Course progress | Extra |
|---|---|---|
| Sun Dec 13 | Units 1–2 | Start a free flashcard deck (Anki or Quizlet) |
| Sun Dec 20 | ~45% | 20 math practice problems |
| **Sun Dec 27** | **~65%. Checkpoint: at least 50%** | — |
| Sun Jan 3 | 100% of the lessons | 30 math practice problems |
| **Sat Jan 9** | Review, then pass the **end-of-course exam** | — |

- **Checkpoint, Sun Dec 27:** if you're **under 50%**, the state exam moves from Feb 6 to **Sat Mar 20** (spring break). Tell me and I'll update the plan.
- **Done when:** the end-of-course exam is passed.

#### Step 1.8: Save your course completion report
- **When:** the day you pass (target Sat Jan 9) · **Time:** 10 min · **Cost:** $0
- [ ] Download the completion report PDF.
- [ ] Save it in two places (e.g., Google Drive and your phone).
- [ ] Print one copy. You show it at the state exam.
- **Done when:** you have the PDF saved twice and one printed copy.

---

### PHASE 2: The state exam (Mon Jan 11 – Sat Feb 6)

#### Step 2.1: Watch for your exam eligibility
After the state approves your application, the testing company (Pearson VUE) gets your eligibility and you receive an admission notice ([RE 1 form](https://www2.myfloridalicense.com/re/documents/DBPR_RE_1_Sales_Associate_Application.pdf)). How long it takes is **UNVERIFIED**.
- **When:** expect around mid-January · **Time:** 5 min a week · **Cost:** $0
- [ ] Check your email and your DBPR account each week.
- [ ] **If nothing has arrived by Fri Jan 22:** look at your DBPR application status for anything missing (usually fingerprints or a document) and fix it that day.
- **Done when:** you have the eligibility email or letter.

#### Step 2.2: Book the exam the same day
- **When:** the day eligibility arrives · **Time:** 30 min · **Cost:** **$57.75** ([DBPR exam fee schedule](https://www2.myfloridalicense.com/servop/testing/documents/cbt_exam_admin_Fee_2023.pdf))
- [ ] Book an Orlando-area seat for **Sat Feb 6, 2027**. If it's full, take the nearest date. Seat availability is **UNVERIFIED**, so book fast.
- **Done when:** you have a booking confirmation.

#### Step 2.3: Study about 7 hours a week, with checkpoints
The full study plan, with the math formulas to memorize, is in `01` §3. The checkpoints:

| By | Focus | Check |
|---|---|---|
| Sun Jan 17 | License law, commission rules, disclosures | 50-question quiz, at least 75% |
| Sun Jan 24 | Contracts, brokerage procedures | Timed half-exam (50 Q / 105 min), at least 75% |
| **Sun Jan 31** | Mortgages, appraisal, taxes, math | **Full timed practice exam #1: at least 80%** |
| Fri Feb 5 | Your 3 weakest areas | Full timed practice exam #2: at least 85% |

- **If practice exam #1 is under 75% on Jan 31:**
  - reschedule the state exam to **Sat Feb 27**;
  - consider one extra exam-prep product (about $30–60, **UNVERIFIED**);
  - pause AutoMyMail until the exam.
- **If practice exam #2 is under 80% on Feb 5:** reschedule rather than gamble.

#### Step 2.4: Take the state exam
- **When:** Sat Feb 6 · **Time:** 3.5 h exam, plus travel · **Cost:** $0 (already paid)
- The exam is **100 multiple-choice questions in 3.5 hours.** You need **75 or higher** to pass, and you get your result at the test center ([Candidate Information Booklet](https://www2.myfloridalicense.com/servop/testing/documents/RE%5Fsales%5Fcibs.pdf)).
- [ ] The week before, read the booklet's sections on ID and what to bring.
- [ ] Bring your printed course completion report.
- **Be realistic:** only **48%** of first-time Florida candidates passed in FREC's June 2026 report ([FREC report](https://www2.myfloridalicense.com/re/documents/FREC%20Meeting%20Documents/2026/06/0626FREC_Report_Division.pdf)). A retake is normal, not a disaster: **$57.75**, with the fallback date **Sat Mar 20** (spring break).
- **Done when:** you have the pass report in hand.

#### Step 2.5: Right after you pass
- **When:** within 2 days of passing · **Time:** 15 min · **Cost:** $0
- [ ] Look yourself up with "Verify a License" on <https://www.myfloridalicense.com>. Your license number should appear within about 48 hours.
- [ ] Write down your **license number** and the **expiration date**.
- [ ] Put the expiration date in your calendar with two reminders: 6 months before and 3 months before.
- Why the date matters: you must finish a **45-hour post-licensing course before your first renewal**, or the license becomes void and you start over ([§475.17(3)(a)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0400-0499/0475/Sections/0475.17.html)). You'll do it this summer (step 5.4).
- **Done when:** both dates are in your calendar.

---

### PHASE 3: Choose a brokerage (Mon Jan 18 – Fri Feb 19, alongside studying)

#### Step 3.1: Make your interview list
- **When:** week of Jan 18 · **Time:** 30 min · **Cost:** $0
- [ ] Start with these four: **Bear Team, Keller Williams** (one Orlando office), **La Rosa Realty, Coldwell Banker**. That's two strong on training, two low-cost.
- [ ] Add **Sand Dollar Realty** fifth. It says it's investor-focused but usually wants experienced agents, so ask who they'd recommend.
- Details and sources are in `01` §4.5. All their terms are **UNVERIFIED** until you have them in writing.
- **Done when:** you have 5 names, each with a phone number or email.

#### Step 3.2: Ask for interviews
- **When:** week of Jan 18 · **Time:** 30 min · **Cost:** $0
- [ ] Send each one something like this:

> Hi [name], I'm a UCF computer science student taking the Florida sales associate exam on Feb 6. I'm interested in working with investor buyers part-time (about 10 hours a week during the school year). I'm also building a small email-software tool for agents, and I'd want to talk about your outside-business policy. Could we set up a 30-minute conversation about joining [brokerage] in the next few weeks? — Cam [Last name], [phone]

- **Done when:** at least 4 interviews are on your calendar (target: by Sun Jan 24).

#### Step 3.3: Do the interviews
- **When:** late January to Feb 19. Do most of them **after** the exam. · **Time:** ~1 h each · **Cost:** $0
- [ ] Bring the question list from `01` §4.3, printed or on your phone.
- [ ] Take notes in the scorecard from `01` §4.2 (score each item 1–5).
- [ ] Ask each broker to **write down** your total first-year cost at 0, 3 and 6 deals.
- **Done when:** every interview has a filled-in scorecard.

#### Step 3.4: Get the "must-have" in writing
This is **pass/fail**. A broker who won't put it in writing is out. Ask for an email or a letter that answers:
- [ ] **B1:** "Can I run AutoMyMail as an outside software business?"
- [ ] **B2:** "Can I sell it to agents at **other** brokerages?"
- [ ] **B3:** "Can I offer it to agents **in this office**? If so, how?"
- [ ] **B4:** "Does the brokerage claim any part of the software or its revenue?"
- [ ] **B5:** "Can I use it on my own client email later? From which mailbox?"
- **Done when:** you have written answers from your top choice.

#### Step 3.5: Choose
- **When:** by **Fri Feb 19** · **Time:** 1 h · **Cost:** $0
- [ ] Pick the best total score that passed step 3.4.
- [ ] Tell them you plan to **activate the week of May 24**, after finals. Ask what they'll need from you then.
- **If no broker gives written approval:** either pick the best broker that allows **personal use only** and hold off on selling, or extend the search by 2 weeks. **Never activate without the policy in writing.**
- **Done when:** you have an offer from the broker you chose, plus their written answers.

---

### PHASE 4: Spring semester (Feb 20 – May 23). The license stays inactive.

#### Step 4.1: Email the Realtor association (ORRA)
- **When:** any time in January · **Time:** 10 min · **Cost:** $0
- [ ] Send this to membership@orlandorealtors.org:

> Hello, I expect to join ORRA as a new sales associate around May 24, 2027. Could you tell me: (1) the 2027 join amounts by month, including Stellar MLS; (2) whether joining after the May 20 Stellar renewal means paying a full year of MLS fees; and (3) whether there's any discount for new licensees or students? Thank you, Cam [Last name]

- **Done when:** sent. When they reply, send me the numbers and I'll update the money table.

#### Step 4.2: Save the activation money
- **When:** Feb – May · **Time:** — · **Cost:** about **$1,050–1,500**, plus brokerage fees
- This is **on top of** your $1,000 budget. The range comes from ORRA's 2026 schedule: about $1,045 to join in May, about $1,507 in June ([ORRA dues PDF](https://www.orlandorealtors.org/clientuploads/Membership/Landing-Page/ORRA-2026-2027-ORRA-Dues-and-Fees.pdf)). Which one applies to a May 24 join is **UNVERIFIED**; that's question 2 in step 4.1.
- [ ] Set aside part of your lifeguard pay each paycheck.
- **Done when:** the money is set aside by mid-May.

#### Step 4.3 (optional): Go to an investor meetup as a learner
- **When:** any time · **Time:** 2 h · **Cost:** usually free or cheap
- [ ] Find a local real estate investor association (REIA) meetup.
- [ ] Listen and learn, following the rules in Part 3. No deals, no "I can find you properties."

---

### PHASE 5: Activate and start (week of Mon May 24, then summer)

#### Step 5.1: Get activated
- **When:** week of May 24 · **Time:** 2–3 h · **Cost:** the step 4.2 money, plus brokerage fees
- [ ] Your broker adds you online, or you file the RE 11 form ([DBPR checklist](https://www.myfloridalicense.com/CheckListDetail.asp?SID=&xactCode=3020&clientCode=2501&XACT_DEFN_ID=1101)).
- [ ] Join ORRA and Stellar MLS and pay.
- **Done when:** "Verify a License" shows your license as **Current, Active** under your broker's name.

#### Step 5.2: Book your required classes
- **When:** the same week · **Time:** 30 min to book
- [ ] Book the REALTOR® orientation, fair housing and ethics classes (due within 90 days).
- [ ] Book Stellar 100, MLS 101 and MLS 102 (due within 60 days).

Both deadlines are from ORRA's guide.
- **Done when:** all classes are on your calendar.

#### Step 5.3: Get your templates approved
- **When:** first two weeks · **Time:** 1 h
- [ ] Fill in the Facebook post, DM and intake-form templates in `01` §6 with your registered name and the brokerage's exact name.
- [ ] Get your broker's written OK before using any of them.
- **Done when:** you have the broker's written OK.

#### Step 5.4: Post-licensing course (45 hours)
- **When:** summer 2027, well before your deadline from step 2.5 · **Time:** 45 h · **Cost:** about $99–189 (**UNVERIFIED** at checkout; options in `01` §7)
- **Done when:** the completion shows on your DBPR record.

#### Step 5.5: Your first 90 days as an agent
Follow the table in `01` §8. In short: investor conversations every week, saved MLS searches for each investor, and a **signed buyer agreement before any showing**.

---

### THE AUTOMYMAIL TRACK (in the background, about 1–3 hours a week of YOUR time)

I write the code. Here's your part, in order.

#### Step A1: Say "go step c"
- **When:** **after your end-of-course exam (~Jan 9).** The course comes first. · **Time:** 1 min · **Cost:** $0
- [ ] Message me "go step c".
- I'll then build:
  - a settings page in the sheet;
  - checks that every draft must pass (your signature, no made-up prices or times);
  - the first test with the real AI, on fake emails only.
- **Done when:** I report back with test results.

#### Step A2: Make a separate test Gmail account
- **When:** before step c's real-AI test (January) · **Time:** 15 min · **Cost:** $0
- [ ] Create a brand-new Gmail account just for testing AutoMyMail.
- [ ] Never forward real people's emails into it.
- **Done when:** you can log in to it.

#### Step A3: Set up an Anthropic account for the AI bill
- **When:** January · **Time:** 20 min · **Cost:** **$5**, the minimum credit purchase ([Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing))
- [ ] Create an account at <https://platform.claude.com>.
- [ ] Buy $5 of credits.
- [ ] Set a low monthly spend limit (e.g., $10).
- [ ] **Never paste your API key into a chat, an email, or a file.** When we get there, I'll show you a safe way to give it to the test project.
- **Done when:** you can see $5 of credit in the account.

#### Step A4: Review each step's report
- **When:** Jan – Mar · **Time:** about 1 h a week
- After each coding step I send a short report: what changed, the test results, and anything I couldn't verify.
- [ ] Read it.
- [ ] Ask about anything unclear.
- [ ] Say "go" for the next step.

#### Step A5: Install AutoMyMail on the test Gmail
- **When:** late Feb – early Mar · **Time:** about 1 h, using my install guide · **Cost:** $0

#### Step A6: The 14-day test run
- **When:** Mon Mar 15 – Sun Mar 28 (spring break) · **Time:** about 10 min a day · **Cost:** a few dollars of AI credit
- The test inbox gets fed fake emails. You read the daily summary.
- **Done when:** 14 days in a row with **no failure that didn't alert you**. Any surprise failure means fix it and run 7 more clean days before selling anything.

#### Step A7: One lawyer consultation
- **When:** late March · **Time:** 30 min, plus 30 min of prep · **Cost:** maybe ~$25 through a bar referral program (**UNVERIFIED** for Orlando, per the [Florida Bar referral FAQ](https://lrs.floridabar.org/faq))
- [ ] Bring the questions from `06`, in this order: A1, A2, A8, A3, A6. They're already written out; you read them aloud.
- **Done when:** you have the answers written down.

#### Step A8: Sell, but only with all three green lights
1. ✅ the 14-day test run is clean (A6);
2. ✅ your broker approved it in writing (step 3.4);
3. ✅ the lawyer consult is done (A7).

Then, starting April:
- [ ] Offer agents **outside your future office** a free "Lead Response Audit": a report on how fast they answer their own leads.
- [ ] Turn interested agents into founding clients.

The full playbook is in `05`. **Decision day is Sun Apr 25:** keep going, change the offer, or stop (rules in `05` §5).

**Honest odds:** about a 30–40% chance of a first paying client by May 21. **August is the realistic target.**

---

## Part 5. Calendar at a glance

| Date | What |
|---|---|
| Thu Dec 10 | Last final. Buy the course. |
| Fri Dec 11 | Submit the RE 1 application |
| Sat Dec 12 – Tue Dec 15 | Fingerprints |
| **Sun Dec 27** | **Checkpoint: course at least 50%** |
| **Sat Jan 9** | **Course done; end-of-course exam passed** |
| ~Jan 9 | Say "go step c" for AutoMyMail |
| Mon Jan 11 | Spring classes start |
| ~Mid-January | Exam eligibility arrives: book Feb 6 the same day |
| Fri Jan 22 | If no eligibility yet, check DBPR for what's missing |
| Week of Jan 18 | Broker list made, interview emails sent |
| **Sun Jan 31** | **Practice exam #1: at least 80%** (under 75% means move to Feb 27) |
| **Sat Feb 6** | **STATE EXAM** |
| **Fri Feb 19** | **Choose your broker, with written AutoMyMail approval** |
| Mon Mar 15 – Sun Mar 28 | Spring break: AutoMyMail 14-day test run (exam fallback: Sat Mar 20) |
| Late March | Lawyer consultation |
| April | Sell AutoMyMail, only if all 3 green lights are on |
| Sun Apr 25 | AutoMyMail decision: go, change, or stop |
| Wed Apr 28 – Tue May 4 | Finals: AutoMyMail on autopilot, minimum license work |
| **Week of Mon May 24** | **Activate your license** |
| Summer | Post-licensing course; first investor clients |

UCF dates are from the [Fall 2026](https://calendar.ucf.edu/2026/fall) and [Spring 2027](https://calendar.ucf.edu/2027/spring) calendars.

---

## Part 6. Money at a glance

**Inside your $1,000 budget:**

| Item | When | Cost | Source |
|---|---|---|---|
| Course | Dec 10–11 | ~$165–179 | Step 1.1 links (**UNVERIFIED** at checkout) |
| RE 1 application | Dec 11 | $62.75 | [RE 1 form](https://www2.myfloridalicense.com/re/documents/DBPR_RE_1_Sales_Associate_Application.pdf) |
| Fingerprints | Dec 12–15 | ~$50–90 | **UNVERIFIED** |
| State exam | Jan | $57.75 | [DBPR fee schedule](https://www2.myfloridalicense.com/servop/testing/documents/cbt_exam_admin_Fee_2023.pdf) |
| Possible retake | Feb–Mar | $57.75 | Same |
| Anthropic credits | Jan | $5 | [Pricing](https://platform.claude.com/docs/en/about-claude/pricing) |
| Lawyer consult | March | ~$25 | **UNVERIFIED** |
| Outreach email domain and mailbox | April | ~$45 | **UNVERIFIED** |
| Post-licensing course | Summer | ~$99–189 | **UNVERIFIED** |
| **Total** | | **about $480–640** | Leaves ~$360 of headroom |

**Outside the budget:** activation in late May, about **$1,050–1,500** plus brokerage fees (step 4.2).

**Hard stop:** if total spending reaches **$800** before you activate, AutoMyMail spends nothing more except the small AI bill.

---

## Part 7. "If this happens, do this"

| If… | Then… |
|---|---|
| A school deadline or exam needs the hours | AutoMyMail drops to 0 first, the license second. Never risk your scholarship. |
| Course under 50% on Sun Dec 27 | Move the state exam to Sat Mar 20. AutoMyMail waits until the course is done. |
| End-of-course exam failed on Jan 9 | Retake it within 7 days, per your school's rules. Everything after slides about 2 weeks. |
| No exam eligibility by Fri Jan 22 | Check your DBPR application status and fix what's missing that day. |
| Practice exam #1 under 75% on Jan 31 | Reschedule to Sat Feb 27. Consider one extra prep product (≤ $60). |
| Failed the state exam | Retake ($57.75). Fallback date Sat Mar 20. |
| Failed it twice by Mar 20 | Stop all AutoMyMail selling work. Take a live review class. Next try after finals. |
| No broker gives written approval by Feb 19 | Choose one that allows personal use only, or search 2 more weeks. Never activate without it in writing. |
| AutoMyMail's 14-day run has a surprise failure | Fix it, then run 7 more clean days. No selling until it's clean. |
| No paying clients and fewer than 2 pilots by May 30 | Stop selling for the summer. Use it yourself. Decide in August. |

---

## Part 8. Questions only you can answer (reply in chat when you can)

1. **Holidays:** any travel or extra lifeguard shifts between Dec 11 and Jan 10? Is ~25 hours a week realistic, including Christmas week?
2. **Hours:** about how many hours a week can you give during spring break (I assumed 20), and in summer from May 10 (I assumed 15)?
3. **Goal for AutoMyMail:** in 2027, is it mainly about **making money**, or about **a portfolio project for CS internships**? Both are fine. It changes when we'd stop.
4. **Real samples:** do you know any agent (family or friends) who'd share a few Zillow-type lead emails with names, emails and phone numbers blacked out? Real samples make AutoMyMail much more trustworthy than my guesses.
5. **Your Google account:** is your main account regular Gmail (@gmail.com) or a school/work account?
6. **Anthropic:** do you already have an account at platform.claude.com (the developer site, not the chat app)?

---

## Part 9. Words you'll see

| Word | Meaning |
|---|---|
| **DBPR** | Florida's Department of Business and Professional Regulation. It issues your license. Website: MyFloridaLicense.com. |
| **FREC** | Florida Real Estate Commission. It sets the rules. |
| **RE 1** | The license application form you file online |
| **Livescan** | Digital fingerprinting for the background check |
| **Pearson VUE** | The company that runs the state exam |
| **Sales associate** | Florida's name for a beginning real estate agent. You always work under a broker. |
| **Broker / brokerage** | The licensed company (and person) you work under. All your pay goes through them. |
| **Active / inactive license** | Inactive: you passed, but no broker has activated you, so you can't do paid real estate work. Active: you can. |
| **REALTOR® / ORRA** | A trademarked title for members of the National Association of REALTORS®. ORRA is the Orlando branch. Joining costs annual dues. |
| **MLS (Stellar MLS)** | The shared database of homes for sale that agents use. It has its own fee. |
| **Buyer agreement** | A signed contract with a buyer, required before you show them any home |
| **Post-licensing** | A 45-hour course you must finish before your first license renewal |
| **Apps Script** | Google's way to run small programs inside a Google account. AutoMyMail runs on it. |
| **Trigger** | The timer that makes AutoMyMail run every 10 minutes |
| **API key** | A password that lets a program use Claude and bills your account. Keep it secret. |
| **Synthetic data** | Made-up emails and people, used for testing so no real person is involved |
| **GitHub / repo / branch** | GitHub stores your code. A repo is one project. A branch is a side copy where changes wait until you accept them. |
| **Draft** | An email written and saved but not sent. AutoMyMail only makes drafts. |

---

## Part 10. How to work with me

- **"go step c"** (then d, e…) starts the next AutoMyMail coding step. I build one step at a time and report back. I never touch a real inbox, send email, or use real people's data.
- **"explain [anything] simply"** works for any word, file, or step in this plan.
- **"I'm behind on [step]"** or **"I failed [exam]"** gets you an updated plan with new dates.
- **What I can't do for you:**
  - buy the course or pay fees;
  - file your application;
  - call brokers;
  - give legal advice. Legal questions go to the lawyer or your broker; they're already written out in `06`.
