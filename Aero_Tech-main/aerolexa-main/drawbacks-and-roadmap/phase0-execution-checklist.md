# Phase 0 – Execution Checklist

## 1️⃣ Preparation (Week 1)
- [ ] **Book 5‑8 discovery interviews** (LinkedIn, ICAI forums, local chambers).  
- [ ] **Create interview calendar** and send invitations with the **Interview Guide** (`phase0-interview-guide.md`).  
- [ ] **Set up a shared Google Sheet** for note‑taking (template included in the guide).  
- [ ] **Prepare the Van Westendorp survey** using the questionnaire in `phase0-survey-van-westendorp.md`; create a Google Form or Microsoft Forms link.  
- [ ] **Compile the competitive matrix** data from public sources (Tally, Zoho, ClearTax pricing & feature lists).  
- [ ] **Create a pilot sandbox** (Docker‑compose up, Mailpit, worker) – test that `npm run tenancy-audit --strict` and `npm run drill:backup` run without errors.

## 2️⃣ Interviews (Week 1‑2)
- [ ] **Conduct each interview** (15 min total) using the guide.  
- [ ] **Fill the note‑taking template** for every participant.  
- [ ] **Record** whether the “RLS isolation + audit receipt” pain is rated **≥ 4/5**.  
- [ ] **Ask for willingness** to join a free 30‑day pilot.  
- [ ] **Thank** participants and send a follow‑up email with a brief “thank you” and next‑step outline.

## 3️⃣ Pilots (Week 2‑3)
- [ ] **Onboard 2‑3 pilot firms** – give them the Docker‑compose sandbox.  
- [ ] **Provide instructions** to run: `npm run tenancy-audit --strict` and `npm run drill:backup`.  
- [ ] **Collect** the output receipts (`data/backup-drill.json`, audit‑audit report).  
- [ ] **Ask** participants: “How much time did the scripts save compared with your current process?”  
- [ ] **Record** NPS‑style feedback and any feature requests.  
- [ ] **Terminate** pilots after 30 days or when the firm indicates they’ve seen value.

## 4️⃣ Survey (Week 3‑4)
- [ ] **Distribute the Van Westendorp survey** to pilot participants + 10 additional prospects.  
- [ ] **Set a deadline** (7 days).  
- [ ] **Export** responses to a spreadsheet.  
- [ ] **Compute** the price band (Optimal Price, Indifference Price, Acceptable Range) using the formulas in the survey guide.  
- [ ] **Verify** that ≥ 60 % of respondents fall inside the acceptable range.

## 5️⃣ Competitive Analysis (Week 4)
- [ ] **Finalize the competitive matrix** (`phase0-competitive-matrix.md`).  
- [ ] **Highlight** Ledgerly’s unique checks (RLS, receipt, Mailpit).  
- [ ] **Use** the matrix in interview debriefs and pilot presentations.

## 6️⃣ Decision Point (End of Week 4)
- [ ] **Exit criteria check:**  
  - ≥ 4 interviewees rate pain ≥ 4/5 **AND**  
  - ≥ 2 pilots report “saved ≥ 3 hrs/week” **AND**  
  - ≥ 60 % of survey respondents accept the price band (e.g., ₹1 200‑₹2 500).  
- [ ] **If all three are met:** proceed to **Phase 1** (build compliance add‑ons).  
- [ ] **If not:** hold a debrief, capture the main objections, and either (a) re‑run a smaller set of interviews, or (b) pivot the value proposition.

## 7️⃣ Deliverables (to be committed to repo)
- `drawbacks-and-roadmap/phase0-interview-guide.md` – already created.  
- `drawbacks-and-roadmap/phase0-survey-van-westendorp.md` – already created.  
- `drawbacks-and-roadmap/phase0-competitive-matrix.md` – already created.  
- `drawbacks-and-roadmap/phase0-execution-checklist.md` – already created.  
- (Optional) `pilot-results.json` – to be created after pilot completion, containing each pilot’s time‑saved, NPS, and willingness‑to‑pay.

---
*Checklist ends here. Follow each item in order; the Phase 0 exit criteria will tell you whether the market need is validated.*

---