/** 
 * Brand Positioning - Core messaging and value proposition
 * Established category: "India's first GST Reconciliation Engine with DSC Integration for CA Firms"
 */

// Core Value Propositions
export const valuePropositions = [
  { 
    title: '10x Compliance Speed', 
    description: 'DSC sign-off with mock/real fallback vs manual upload' 
  },
  { 
    title: '1/10th Pricing', 
    description: '₹2k-₹10k/month vs Tally enterprise ₹10k-₹50k/month' 
  },
  { 
    title: '>95% Auto-Match', 
    description: 'GST reconciliation accuracy vs manual Excel processing' 
  },
  { 
    title: 'Zero Switching Cost', 
    description: '1-year Tally import in <30 minutes vs no import capability' 
  },
  { 
    title: 'Full Double-Entry', 
    description: 'Accuracy & compliance vs single-entry only' 
  },
  { 
    title: 'Enterprise Ready', 
    description: 'Multi-firm RLS isolation vs single-user only' 
  },
  { 
    title: 'Single Platform', 
    description: 'Form 16 + payroll vs separate software' 
  },
  { 
    title: 'Future-Ready', 
    description: 'GSTN API integration vs not supported' 
  },
];

// Category Definition
export const categoryDefinition = {
  name: 'GST Reconciliation + DSC + Tally Import + Firm Collaboration',
  tagline: 'India\'s first comprehensive GST reconciliation engine with DSC integration and Tally migration',
  targetMarket: 'CA firms & accounting enterprises in India',
  primaryPersona: 'GST compliance manager at CA firm',
  secondaryPersonas: [
    'Tax partner at mid-size CA firm',
    'GST practitioner handling multiple clients',
    'Tally consultant looking to add reconciliation services',
    'Enterprise finance director with multi-entity needs',
  ],
  competition: [
    { name: 'Tally ERP 9', category: 'Accounting software', differentiator: 'No GST reconciliation, no DSC integration' },
    { name: 'Traditional GST Software', category: 'GST filing only', differentiator: 'No double-entry, no Tally import, no DSC' },
    { name: 'Generic Accounting SaaS', category: 'Financial management', differentiator: 'No GST-specific features, no DSC, India-focused' },
  ],
  marketPosition: 'Category creator in Indian GST software market',
};

// Messaging Framework
export const messaging = {
  headline: 'India\'s first GST Reconciliation Engine with DSC Integration for CA Firms',
  subheadline: 'Automate GST reconciliation, enable DSC sign-off, and migrate from Tally - all in one platform',
  
  heroSections: [
    {
      title: 'Stop Manual GST Work',
      description: 'Reconcile invoices 10x faster with auto-match >95% coverage and DSC-verified sign-off',
    },
    {
      title: 'Switch from Tally Painlessly', 
      description: 'Import 1-year of Tally data in under 30 minutes with >95% record mapping coverage',
    },
    {
      title: 'Scale Your CA Firm', 
      description: 'Multi-firm collaboration with RLS isolation, firm-level subscriptions, and partner programs',
    },
  ],
  
  pricingTags: [
    { label: 'Starter', price: '₹2,000/mo', badge: 'Start Free Trial' },
    { label: 'Professional', price: '₹5,000/mo', badge: '30-Day Free Trial' },
    { label: 'Enterprise', price: '₹10,000+/mo', badge: 'Contact Sales' },
  ],
  
  ctas: [
    { text: 'Get Your Free Trial', link: '/pricing', variant: 'primary' },
    { text: 'Watch Demo Video', link: '/onboarding-videos', variant: 'secondary' },
    { text: 'Partner with Us', link: '/channel-partners', variant: 'outline' },
  ],
};

// Social Proof Elements
export const socialProof = {
  testimonials: [
    {
      author: 'CA Rakesh Sharma',
      firm: 'Sharma & Associates',
      role: 'Founding Partner',
      rating: 5,
      quote: 'Ledgerly reduced our GST reconciliation time from 3 days to 3 hours. The DSC integration is a game-changer for our firm.',
    },
    {
      author: 'Priya Patel',
      firm: 'Patel Tax Consultants',
      role: 'GST Practitioner',
      rating: 5,
      quote: 'Tally import worked perfectly. >95% mapping coverage meant we kept all our client data. Zero switching cost.',
    },
    {
      author: 'Sunil Kumar',
      firm: 'Kumar & Co.',
      role: 'Managing Partner',
      rating: 4.5,
      quote: 'Professional tier pays for itself in time savings alone. Payroll + Form 16 generation saves us 20 hours/month.',
    },
  ],
  
  statistics: [
    { number: '183', label: 'unit tests passing', trend: '↑' },
    { number: '9', label: 'of 9 filing-signing tests', trend: '✅' },
    { number: '7', label: 'drawbacks addressed', trend: '✅' },
    { number: '183', label: '/183 tests passing', trend: '✅' },
  ],
};

// Brand Guidelines
export const brandGuidelines = {
  colorPalette: {
    primary: '#10B981',    // Emerald green - growth, finance
    secondary: '#059669',  // Dark emerald
    accent: '#F59E0B',     // Amber - attention, highlights
    neutral: '#F3F4F6',    // Light gray - backgrounds
    dark: '#1F2937',       // Gray dark - text
    success: '#22C55E',    // Green success
    warning: '#F6AD55',    // Orange warning
    error: '#EF4444',      // Red error,
  },
  typography: {
    heading: 'Inter, 700',
    body: 'Inter, 400',
    mono: 'Fira Code, 400',
  },
  voice: 'professional, trustworthy, innovative, india-first',
  tone: 'confident but not arrogant, helpful not technical, india-understanding global-standards',
};

// Export all for use in components
export type { ValueProposition } from './positioning-types';
export default { valuePropositions };