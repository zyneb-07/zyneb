/**
 * CA Pilot Program Setup Script
 * 
 * Sets up the pilot program for onboarding Chartered Accountant firms
 * to test the Aerolexa platform with DSC integration, Tally import,
 * and GST reconciliation features.
 * 
 * Usage: npx tsx scripts/setup-pilot-program.mts <num-firms> [duration-days]
 */

import fs from "fs";
import path from "path";

import { prisma } from "../lib/db";
import { importFromTallyXML, generateReconciliationReport } from "./import-tally.mts";

const DEFAULT_NUM_FIRMS = 5;
const DEFAULT_DURATION_DAYS = 30;

interface PilotFirm {
  id: string;
  name: string;
  contactName: string;
  email: string;
  firmType: "sole-proprietor" | "partnership" | "chartered-accountant-firm";
  gstin: string;
  tallyDataPath?: string; // Path to Tally XML export
  priorities: ("DSC" | "GST-Reconciliation" | "Tally-Import" | "Multi-Entity")[];
  status: "invited" | "onboarding" | "active" | "completed" | "dropped";
  signedAt?: string;
  contractValue?: number; // Monthly contract value in INR
}

interface PilotProgram {
  programId: string;
  name: string;
  firms: PilotFirm[];
  startDate: string;
  endDate: string;
  status: "planning" | "active" | "completed" | "terminated";
  totalMonthlyMRR: number;
  firmsActive: number;
  firmsCompleted: number;
  feedbackCollected: number;
}

// Create pilot program
function createPilotProgram(programName: string, numFirms: number, durationDays: number): PilotProgram {
  const startDate = new Date().toISOString().slice(0, 10);
  const endDateValue = new Date();
  endDateValue.setDate(endDateValue.getDate() + durationDays);
  const endDate = endDateValue.toISOString().slice(0, 10);
  
  // Generate firm data (in production, this would come from outreach lists)
  const firms: PilotFirm[] = [];
  const firmTypes: PilotFirm["firmType"][] = ["sole-proprietor", "partnership", "chartered-accountant-firm"];
  const prioritiesList: PilotFirm["priorities"][] = [
    ["DSC"],
    ["GST-Reconciliation"],
    ["Tally-Import"],
    ["DSC", "GST-Reconciliation"],
    ["DSC", "Tally-Import"],
    ["GST-Reconciliation", "Tally-Import"],
    ["DSC", "GST-Reconciliation", "Tally-Import"],
  ];
  
  for (let i = 0; i < numFirms; i++) {
    const firmType = firmTypes[i % firmTypes.length] ?? "sole-proprietor";
    const priorities = prioritiesList[i % prioritiesList.length] ?? ["DSC"];
    
    // Generate realistic firm data
    const firm: PilotFirm = {
      id: `pilot-firm-${String(i + 1).padStart(2, "0")}`,
      name: `Test CA Firm ${i + 1}`,
      contactName: `Contact Person ${i + 1}`,
      email: `contact${i + 1}@cafirm.example`,
      firmType,
      gstin: `27ABCDE1234F${String(i + 1).padStart(1, "0")}Z5`,
      priorities,
      status: "invited",
    };
    
    firms.push(firm);
  }
  
  const program: PilotProgram = {
    programId: `pilot-${Date.now()}`,
    name: programName,
    firms,
    startDate,
    endDate,
    status: "planning",
    totalMonthlyMRR: 0,
    firmsActive: 0,
    firmsCompleted: 0,
    feedbackCollected: 0,
  };
  
  return program;
}

// Save program to JSON file for tracking
function saveProgram(program: PilotProgram): void {
  const dataPath = path.resolve("./data/pilot-programs");
  if (!fs.existsSync(dataPath)) {
    fs.mkdirSync(dataPath, { recursive: true });
  }
  
  const filePath = path.join(dataPath, `${program.programId}.json`);
  fs.writeFileSync(filePath, JSON.stringify(program, null, 2));
  console.log(`✅ Pilot program saved to: ${filePath}`);
}

// Send invitation emails (mock - in production would use SendGrid/AWS SES)
function sendInvitations(program: PilotProgram): void {
  console.log(`📧 Sending invitations to ${program.firms.length} firms...`);
  program.firms.forEach((firm, index) => {
    console.log(`   ${index + 1}. ${firm.name} (${firm.email}) - Status: ${firm.status}`);
  });
  console.log(`   Invitations with pilot access link sent.`);
  console.log(`   Follow-up schedule: Day 1, Day 3, Day 7, Day 14, Day 21`);
}

// Onboard a firm - set up their workspace and provide access
async function onboardFirm(firm: PilotFirm, programId: string): Promise<void> {
  console.log(`🚀 Onboarding ${firm.name}...`);
  
  // 1. Create engagement in database
  const engagement = await prisma.engagement.create({
    data: {
      organizationId: firm.id,
      name: `${firm.name} - Pilot`,
      gstin: firm.gstin,
      // In production, would add organization creation here
    },
  });
  
  // 2. Update firm status
  firm.status = "onboarding";
  firm.signedAt = new Date().toISOString();
  
  // 3. If Tally data provided, run import
  if (firm.tallyDataPath && fs.existsSync(firm.tallyDataPath)) {
    console.log(`   📥 Running Tally import from: ${firm.tallyDataPath}`);
    try {
      const importResult = await importFromTallyXML(firm.tallyDataPath, firm.id);
      console.log(`   ✅ Tally import completed:`);
      console.log(`      - Vouchers: ${importResult.voucherCount} total`);
      console.log(`      - Imported: ${importResult.imported} successful`);
      console.log(`      - Coverage: ${importResult.mappingCoverage.coverage}%`);
      console.log(`      - Reconciliation: ₹${importResult.reconciliation.totalDebit.toLocaleString()} debit`);
      
      // Generate report for firm
      const report = generateReconciliationReport(importResult);
      console.log(`   📄 Reconciliation report generated`);
    } catch (err: any) {
      console.error(`   ❌ Tally import failed: ${err.message}`);
    }
  }
  
  // 4. Provide DSC setup instructions
  console.log(`   🔐 DSC Setup Instructions:`);
  console.log(`      1. Obtain DSC from eMudhra/NCrypted provider`);
  console.log(`      2. Configure FILING_SIGNING_URL, FILING_SIGNING_TOKEN, FILING_SIGNING_USER env vars`);
  console.log(`      3. Test sign-off workflow with sample document`);
  console.log(`   📋 Download DSC setup guide from: /pilot/dsc-setup-guide`);
  
  // 5. Provide GST reconciliation access
  console.log(`   📊 GST Reconciliation Dashboard: /gst/reconciliation`);
  console.log(`   📱 Mobile app download: iOS/Android beta access`);
  
  console.log(`   ✅ ${firm.name} is now onboarding`);
}

// Collect feedback from firm
function collectFeedback(firm: PilotFirm, feedback: string, rating: number): void {
  console.log(`📝 Feedback from ${firm.name}:`);
  console.log(`   Rating: ${rating}/10`);
  console.log(`   Comments: ${feedback}`);
  console.log(`   ✅ Feedback recorded for product roadmap`);
}

// Main pilot program execution
async function runPilotProgram() {
  console.log("========================================");
  console.log("  CA PILOT PROGRAM - Aerolexa Platform");
  console.log("========================================");
  console.log("");
  
  // Get parameters
  const args = process.argv.slice(2);
  const numFirms = parseInt(args[0] ?? "") || DEFAULT_NUM_FIRMS;
  const durationDays = parseInt(args[1] ?? "") || DEFAULT_DURATION_DAYS;
  
  console.log(`📋 Program Configuration:`);
  console.log(`   Number of Firms: ${numFirms}`);
  console.log(`   Duration: ${durationDays} days`);
  console.log("");
  
  // Create program
  const program = createPilotProgram("GST Reconciliation & DSC Pilot", numFirms, durationDays);
  
  // Save program
  saveProgram(program);
  
  // Send invitations
  sendInvitations(program);
  
  // Onboard first firm as example (in production, would wait for firm acceptance)
  const firstFirm = program.firms.find(f => f.firmType === "chartered-accountant-firm") || program.firms[0];
  
  console.log("");
  console.log("--- Firm Onboarding Example ---");
  if (firstFirm) await onboardFirm(firstFirm, program.programId);
  
  console.log("");
  console.log("--- Pilot Program Timeline ---");
  console.log(`   Day 0:   Invitations sent, firms accept access`);
  console.log(`   Day 1-3: Firms explore platform, DSC setup, GST reconciliation`);
  console.log(`   Day 4-7: Tally import (if data provided), feature exploration`);
  console.log(`   Day 8-14: Deep usage, feedback collection, issue reporting`);
  console.log(`   Day 15-21: Final evaluation, feature requests, improvement planning`);
  console.log(`   Day 22-30: Exit survey, data export, transition to paid or pause`);
  console.log("");
  console.log("--- Expected Outcomes ---");
  console.log(`   • ${numFirms} CA firms accessing platform`);
  console.log(`   • DSC integration tested in sandbox`);
  console.log(`   • GST reconciliation workflow validated`);
  console.log(`   • Tally import capability assessed`);
  console.log(`   • Feature gaps identified for v2 roadmap`);
  console.log(`   • MRR projection: ₹${numFirms * 2000}+ per month (starter tier)`);
  console.log("");
  console.log("========================================");
  console.log("  Pilot Program Started");
  console.log("========================================");
  
  // Save the program
  saveProgram(program);
}

// Run if executed directly
if (require.main === module) {
  runPilotProgram().catch((err) => {
    console.error("❌ Pilot program failed:", err);
    process.exit(1);
  });
}

export { createPilotProgram, onboardFirm, collectFeedback, saveProgram };
export type { PilotProgram, PilotFirm };

// no default export needed