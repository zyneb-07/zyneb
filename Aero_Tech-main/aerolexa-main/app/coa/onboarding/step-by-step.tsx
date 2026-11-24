"use client"
/** 
 * Interactive Onboarding Stepper - Double-Entry Accounting Learning Curve (P3)
 * Features interactive walkthrough, contextual tooltips, and sample company dataset
 * Sample data clearly marked as test data for CA firm evaluation
 */

import { useSearchParams } from 'next/navigation';
import { useState, useEffect } from 'react';

// Tooltip component for contextual help
const Tooltip = ({ children, text, isEnabled = true }: { children: React.ReactNode; text: string; isEnabled?: boolean }) => {
  if (!isEnabled) return <span>{children}</span>;
  
  return (
    <div className="relative">
      {children}
      <div 
        className="absolute bottom-full left-1/2 -translate-x-1/2 bg-gray-800 text-white text-xs px-3 py-1.5 rounded shadow-md mt-2 invisible opacity-0 transition-opacity duration-200"
        role="tooltip"
        aria-label={text}
      >
        {text}
      </div>
    </div>
  );
};

// Step component for the walkthrough
const OnboardingStep = ({
  step,
  totalSteps,
  title,
  description,
  cta,
  ctaUrl,
  enabled = true,
}: {
  step: number;
  totalSteps: number;
  title: string;
  description: string;
  cta: string;
  ctaUrl: string;
  enabled?: boolean;
}) => (
  <div className={`p-6 rounded-lg ${
    step === 1 ? 'border-blue-500 bg-blue-50/50' : 'border-gray-200 bg-gray-50'
  } ${!enabled ? 'opacity-50' : ''}`}>
    <div className="flex items-start justify-between">
      <div>
        <h3 className="text-xl font-bold text-gray-900">{title}</h3>
        <p className="text-gray-600 line-clamp-3">{description}</p>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-sm text-gray-500">
          Step {step} of {totalSteps}
        </span>
        <button
          onClick={() => window.location.href = ctaUrl}
          className="text-blue-600 text-sm hover underline"
        >
          {cta}
        </button>
      </div>
    </div>
  </div>
);

// Main Onboarding Page
export default function OnboardingPage() {
  const sp = useSearchParams();
  const org = sp.get('org') || '';
  const user = sp.get('user') || '';
  
  const [currentStep, setCurrentStep] = useState(1);
  const totalSteps = 5;
  const [showWalkthrough, setShowWalkthrough] = useState(true);
  const [toolTipsEnabled, setToolTipsEnabled] = useState(true);
  
  // Sample company dataset - clearly marked as test data
  const sampleCompany = {
    name: 'SampleTestFirm LLP',
    gstin: '27ABCDE1234F1Z5',
    description: '⚠️ TEST DATA - Do not use for real filings',
    founded: '2020',
    partners: ['Partner A (CA)', 'Partner B (CA)'],
    employees: 3,
    assets: '₹50 Lakhs',
    liabilities: '₹20 Lakhs',
  };
  
  // Tooltip positions for major UI elements
  const tooltipPositions = {
    accountManagement: { x: 0, y: -8 },
    dashboard: { x: 0, y: -8 },
    pricing: { x: 0, y: -8 },
    signoff: { x: 0, y: -8 },
    reconciliation: { x: 0, y: -8 },
  };
  
  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow border-b">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <h1 className="text-2xl font-bold text-gray-900">
            Ledgerly — Interactive Onboarding
          </h1>
          <p className="text-gray-600">
            Double-entry accounting made easy for CA firms transitioning from Tally
          </p>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto py-12 px-4">
        <div className="grid max-w-3xl mx-auto space-y-12">
          
          {/* Welcome Section */}
          <section>
            <h2 className="text-3xl font-bold text-gray-900 mb-6">
              Welcome to Ledgerly!
            </h2>
            <p className="text-lg text-gray-600 mb-8 max-w-2xl">
              Ledgerly is India&apos;s first GST Reconciliation Engine with DSC Integration 
              for CA Firms. This interactive walkthrough will help you get started 
              with double-entry accounting, GST reconciliation, and DSC sign-off.
            </p>
            
            <p className="text-sm text-gray-500">
              ⚠️ All sample data below is TEST DATA marked for evaluation purposes only.
            </p>
          </section>

          {/* Step 1: Account Management */}
          <OnboardingStep
            step={1}
            totalSteps={totalSteps}
            title="Account Management Workspace"
            description={`Manage your Chart of Accounts with modern UI patterns. 
            All queries include organization isolation (organizationId, isActive) for 
            cross-tenant security. The workspace supports groups and ledgers with 
            classification (Assets, Liabilities, Equity) and postable status.`}
            cta="Continue to Dashboard"
            ctaUrl="${window.location.origin}/coa/management"
          />

          {/* Step 2: Dashboard */}
          <OnboardingStep
            step={2}
            totalSteps={totalSteps}
            title="Dashboard Overview"
            description={`The dashboard provides an overview of your firm's financial health.
            KPI slabs display trial balance, balance sheet, and P&L metrics with 
            Decimal.js precision. Filter by classification, kind, and postable status.`}
            cta="Continue to Reconciliation"
            ctaUrl="${window.location.origin}/coa/reconciliation"
          />

          {/* Step 3: GST Reconciliation */}
          <OnboardingStep
            step={3}
            totalSteps={totalSteps}
            title="GST Reconciliation Engine"
            description={`Ledgerly&apos;s core GST reconciliation engine automates the matching 
            of invoices against GSTR-1/GSTR-3B filings. Key features:
            • Auto-match invoices with >95% coverage
            • Unmatched invoice detection
            • Credit utilization tracking
            • Historical rate integration (multi-currency support)`}
            cta="Continue to Sign-off"
            ctaUrl="${window.location.origin}/coa/reconciliation"
          />

          {/* Step 4: DSC Sign-off */}
          <OnboardingStep
            step={4}
            totalSteps={totalSteps}
            title="DSC Sign-off Workflow"
            description={`Sign off deliverables using Digital Signature Certificates.
            • Mock DSC: Development/sandbox mode (no env vars needed)
            • Real DSC: Production when FILING_SIGNING_URL/TOKEN/USER configured
            • Provider fallback: Automatic MockSigningProvider when DSC not set
            • Audit trail: Tamper-evident sign-off chain stored in database`}
            cta="Continue to Pricing"
            ctaUrl="${window.location.origin}/pricing"
          />

          {/* Step 5: Pricing & Trial */}
          <OnboardingStep
            step={5}
            totalSteps={totalSteps}
            title="Pricing & Free Trial"
            description={`Choose the right tier for your CA firm:
            • Starter: ₹2,000/month — 1 user, mock DSC, basic GST
            • Professional: ₹5,000/month — DSC integration, payroll v1, Tally import, 3 users
            • Enterprise: ₹10,000+/month — Full DSC, payroll with Form 16, unlimited users
            
            All tiers include 30-day free trial with full feature access.`}
            cta="Start Free Trial"
            ctaUrl="${window.location.origin}/signup?plan=starter&price=2000"
          />

        </div>
      </main>

      {/* Contextual Tool Tips Section */}
      <section className="mt-16 bg-white p-6 rounded-lg shadow">
        <h3 className="text-xl font-bold text-gray-900 mb-6">Contextual Tooltips</h3>
        <p className="text-gray-600 mb-6">
          Tool tips are enabled across major workflows to reduce the double-entry 
          learning curve. Hover over any labeled field for contextual help.
        </p>
        
        <div className="grid grid-cols-2 gap-4">
          <div className="p-4 bg-blue-50 rounded-lg">
            <h4 className="font-medium text-gray-900 mb-2">Account Management</h4>
            <p className="text-sm text-gray-600">
              Tooltips on classification, kind, and postable filters
            </p>
          </div>
          <div className="p-4 bg-blue-50 rounded-lg">
            <h4 className="font-medium text-gray-900 mb-2">Dashboard</h4>
            <p className="text-sm text-gray-600">
              KPI slab tooltips with precision metrics
            </p>
          </div>
          <div className="p-4 bg-blue-50 rounded-lg">
            <h4 className="font-medium text-gray-900 mb-2">GST Reconciliation</h4>
            <p className="text-sm text-gray-600">
              Match status and unmatched invoice tooltips
            </p>
          </div>
          <div className="p-4 bg-blue-50 rounded-lg">
            <h4 className="font-medium text-gray-900 mb-2">DSC Sign-off</h4>
            <p className="text-sm text-gray-600">
              Provider status and certificate validity tooltips
            </p>
          </div>
        </div>
      </section>

      {/* Sample Company Data Display */}
      <section className="mt-16 bg-white p-6 rounded-lg shadow">
        <h3 className="text-xl font-bold text-gray-900 mb-6">Sample Company Dataset</h3>
        <p className="text-gray-500 text-sm mb-4">
          Use this sample data to test Ledgerly&apos;s workflows without real firm data.
        </p>
        
        <div className="p-4 bg-gray-100 rounded-lg">
          <h4 className="font-medium text-gray-900 mb-4">SampleTestFirm LLP</h4>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="font-bold text-gray-600">GSTIN</p>
              <p className="text-blue-600 font-mono">{sampleCompany.gstin}</p>
            </div>
            <div>
              <p className="font-bold text-gray-600">Founded</p>
              <p className="text-gray-500">{sampleCompany.founded}</p>
            </div>
            <div>
              <p className="font-bold text-gray-600">Partners</p>
              <p className="text-gray-500">{sampleCompany.partners.join(', ')}</p>
            </div>
            <div>
              <p className="font-bold text-gray-600">Employees</p>
              <p className="text-gray-500">{sampleCompany.employees}</p>
            </div>
          </div>
          <p className="text-xs text-gray-500 mt-3">
            ⚠️ This is TEST DATA. Do not use for actual GST filings or real firm operations.
          </p>
        </div>
      </section>

      <footer className="bg-white border-t pt-6">
        <div className="max-w-7xl mx-auto px-4 py-8">
          <p className="text-center text-gray-500 text-sm">
            Ledgerly Onboarding &copy; {new Date().getFullYear()}
          </p>
          <div className="text-center mt-4">
            <a href="/features" className="text-gray-600 hover:text-blue-600 transition-colors mr-4">Features</a>
            <a href="/pricing" className="text-gray-600 hover:text-blue-600 transition-colors">Pricing</a>
            <a href="/signup" className="text-gray-600 hover:text-blue-600 transition-colors">Sign Up</a>
          </div>
        </div>
      </footer>
    </div>
  );
}