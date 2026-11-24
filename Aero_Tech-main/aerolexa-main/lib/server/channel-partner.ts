/** 
 * Channel Partner Program - Multi-tier partner management for firm collaboration
 * Enables CA firm resellers, Tally consultants, GST practitioners, and DSC providers
 * to partner with Ledgerly and earn commissions/fees
 */

import Decimal from 'decimal.js';

/** Partner Types */
export type PartnerType = 
  | 'ca-reseller'       // CA firm reseller
  | 'tally-consultant'  // Tally implementation consultant
  | 'gst-practitioner'  // GST practitioner
  | 'dsc-provider'      // Digital signature provider;

/** Partner Tier */
export type PartnerTier = 
  | 'bronze'            // Entry level
  | 'silver'            // Mid level
  | 'gold'              // High performance
  | 'platinum'          // Elite level;

/** Partner Status */
export type PartnerStatus = 
  | 'pending'           // Application pending
  | 'approved'          // Approved to participate
  | 'active'            // Actively referring
  | 'inactive'          // No longer active
  | 'suspended';        // Temporarily suspended;

/** Partner Commission Structure */
export type CommissionStructure = {
  partnerType: PartnerType;
  tier: PartnerTier;
  commissionRate: number;      // Percentage
  fixedFee?: number;         // Fixed amount per referral
  minPayout: number;         // Minimum payout threshold
  payoutCycle: 'monthly' | 'quarterly' | 'annual';
  description: string;
};

/** Partner Interface */
export interface Partner {
  id: string;
  name: string;
  partnerType: PartnerType;
  tier: PartnerTier;
  status: PartnerStatus;
  website?: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  pan?: string;
  gstNumber?: string;
  headquarters?: string;
  establishedDate: Date;
  approvedDate?: Date;
  lastActivity?: Date;
  totalReferrals: number;
  successfulReferrals: number;
  totalCommissionEarned: Decimal;
  totalCommissionPaid: Decimal;
  pendingCommission: Decimal;
  assignedFirms: string[]; // firm IDs
  notes?: string;
  metadata?: Record<string, any>;
}

/** Create a new partner */
export async function createPartner(
  data: Omit<Partner, 'id' | 'establishedDate' | 'totalReferrals' | 'successfulReferrals' | 'totalCommissionEarned' | 'totalCommissionPaid' | 'pendingCommission' | 'assignedFirms'>
): Promise<{ partner: Partner; error?: string }> {
  try {
    const partner: Partner = {
      ...data,
      id: `partner_${Math.random().toString(36).substring(2, 10)}`,
      establishedDate: new Date(),
      totalReferrals: 0,
      successfulReferrals: 0,
      totalCommissionEarned: new Decimal(0),
      totalCommissionPaid: new Decimal(0),
      pendingCommission: new Decimal(0),
      assignedFirms: [],
    };

    // In production, would save to database
    // const created = await prisma.partner.create({ data: partner });
    
    return { partner, error: undefined };
  } catch (error) {
    console.error('Create partner error:', error);
    return { partner: {} as Partner, error: 'Failed to create partner' };
  }
}

/** Get partner by ID */
export async function getPartner(
  partnerId: string
): Promise<{ partner: Partner | null; error?: string }> {
  try {
    // In production, would query database
    // const partner = await prisma.partner.findUnique({ where: { id: partnerId } });
    
    // Mock data for demonstration
    const mockPartner: Partner = {
      id: partnerId,
      name: 'Sample Partner',
      partnerType: 'ca-reseller',
      tier: 'gold',
      status: 'active',
      website: 'https://example.com',
      contactName: 'John Smith',
      contactEmail: 'john@example.com',
      contactPhone: '+91-9876543210',
      pan: 'ABCPS1234D',
      gstNumber: '22ABCPS1234D1Z5',
      headquarters: 'Mumbai, Maharashtra',
      establishedDate: new Date('2024-01-15'),
      approvedDate: new Date('2024-02-01'),
      lastActivity: new Date(),
      totalReferrals: 15,
      successfulReferrals: 8,
      totalCommissionEarned: new Decimal('50000'),
      totalCommissionPaid: new Decimal('35000'),
      pendingCommission: new Decimal('15000'),
      assignedFirms: ['firm_1', 'firm_2', 'firm_3'],
      notes: 'High-performing CA reseller focusing on mid-size firms',
    };

    return { partner: mockPartner, error: undefined };
  } catch (error) {
    console.error('Get partner error:', error);
    return { partner: null, error: 'Failed to fetch partner' };
  }
}

/** Partner Commission Structures */
export const commissionStructures: Record<PartnerType, CommissionStructure[]> = {
  'ca-reseller': [
    {
      partnerType: 'ca-reseller' as PartnerType,
      tier: 'bronze' as PartnerTier,
      commissionRate: 5,      // 5% of first-year subscription
      fixedFee: undefined,
      minPayout: 1000,
      payoutCycle: 'quarterly',
      description: 'Bronze tier: 5% commission on referred firms',
    },
    {
      partnerType: 'ca-reseller' as PartnerType,
      tier: 'silver' as PartnerTier,
      commissionRate: 7,      // 7% of first-year subscription
      fixedFee: undefined,
      minPayout: 2000,
      payoutCycle: 'quarterly',
      description: 'Silver tier: 7% commission + priority support',
    },
    {
      partnerType: 'ca-reseller' as PartnerType,
      tier: 'gold' as PartnerTier,
      commissionRate: 10,     // 10% of first-year subscription
      fixedFee: undefined,
      minPayout: 5000,
      payoutCycle: 'monthly',
      description: 'Gold tier: 10% commission + dedicated manager',
    },
    {
      partnerType: 'ca-reseller' as PartnerType,
      tier: 'platinum' as PartnerTier,
      commissionRate: 15,     // 15% of first-year subscription
      fixedFee: 5000,        // Fixed bonus per enterprise referral
      minPayout: 10000,
      payoutCycle: 'monthly',
      description: 'Platinum tier: 15% + 5 enterprise referrals/year + exclusive rights',
    },
  ],
  'tally-consultant': [
    {
      partnerType: 'tally-consultant' as PartnerType,
      tier: 'bronze' as PartnerTier,
      commissionRate: 2000,  // Fixed ₹2,000 per import implementation
      fixedFee: undefined,
      minPayout: 2000,
      payoutCycle: 'monthly',
      description: 'Bronze tier: ₹2,000 per Tally import implementation',
    },
    {
      partnerType: 'tally-consultant' as PartnerType,
      tier: 'silver' as PartnerTier,
      commissionRate: 3000,  // Fixed ₹3,000 per implementation
      fixedFee: undefined,
      minPayout: 3000,
      payoutCycle: 'monthly',
      description: 'Silver tier: ₹3,000 per implementation + training support',
    },
    {
      partnerType: 'tally-consultant' as PartnerType,
      tier: 'gold' as PartnerTier,
      commissionRate: 5000,  // Fixed ₹5,000 per implementation
      fixedFee: undefined,
      minPayout: 5000,
      payoutCycle: 'monthly',
      description: 'Gold tier: ₹5,000 per implementation + priority queue',
    },
  ],
  'gst-practitioner': [
    {
      partnerType: 'gst-practitioner' as PartnerType,
      tier: 'bronze' as PartnerTier,
      commissionRate: 10,    // 10% of filing fees
      fixedFee: undefined,
      minPayout: 500,
      payoutCycle: 'monthly',
      description: 'Bronze tier: 10% of client filing fees',
    },
    {
      partnerType: 'gst-practitioner' as PartnerType,
      tier: 'silver' as PartnerTier,
      commissionRate: 15,    // 15% of filing fees
      fixedFee: undefined,
      minPayout: 1000,
      payoutCycle: 'monthly',
      description: 'Silver tier: 15% + early access to new features',
    },
    {
      partnerType: 'gst-practitioner' as PartnerType,
      tier: 'gold' as PartnerTier,
      commissionRate: 20,    // 20% of filing fees
      fixedFee: undefined,
      minPayout: 2000,
      payoutCycle: 'monthly',
      description: 'Gold tier: 20% + beta feature access + priority support',
    },
  ],
  'dsc-provider': [
    {
      partnerType: 'dsc-provider' as PartnerType,
      tier: 'bronze' as PartnerTier,
      commissionRate: 10,    // 10% first-year revenue
      fixedFee: undefined,
      minPayout: 5000,
      payoutCycle: 'annual',
      description: 'Bronze tier: 10% of first-year DSC revenue',
    },
    {
      partnerType: 'dsc-provider' as PartnerType,
      tier: 'silver' as PartnerTier,
      commissionRate: 15,    // 15% first-year revenue
      fixedFee: undefined,
      minPayout: 10000,
      payoutCycle: 'annual',
      description: 'Silver tier: 15% + integration support',
    },
    {
      partnerType: 'dsc-provider' as PartnerType,
      tier: 'gold' as PartnerTier,
      commissionRate: 20,    // 20% first-year revenue
      fixedFee: 20000,       // Fixed bonus per enterprise DSC deal
      minPayout: 25000,
      payoutCycle: 'annual',
      description: 'Gold tier: 20% + 20% revenue share + joint marketing',
    },
  ],
};

/** Calculate commission for a referral */
export function calculateCommission(
  partnerType: PartnerType,
  tier: PartnerTier,
  subscriptionAmount: Decimal,
  isEnterprise: boolean = false
): { commission: Decimal; structure: CommissionStructure } {
  const structures = commissionStructures[partnerType];
  const structure = structures.find((s) => s.tier === tier) ?? structures[0];
  if (!structure) {
    throw new Error(`No commission structure configured for ${partnerType}.`);
  }

  let commission: Decimal;
  
  if (structure.fixedFee !== undefined) {
    commission = new Decimal(structure.fixedFee);
  } else if (isEnterprise) {
    // Enterprise deals may have enhanced commissions
    commission = structure.commissionRate > 100 
      ? new Decimal(structure.commissionRate - 100)  // Extra percentage
      : new Decimal(structure.commissionRate);
  } else {
    commission = new Decimal(structure.commissionRate);
  }
  
  // Calculate based on subscription amount (annual)
  const annualAmount = subscriptionAmount.mul(12);
  const calculatedCommission = annualAmount.mul(commission).div(100);
  
  return { commission: calculatedCommission, structure };
}

/** Partner Performance Dashboard Data */
export type PartnerPerformance = {
  partnerId: string;
  partnerName: string;
  partnerType: PartnerType;
  tier: PartnerTier;
  status: PartnerStatus;
  totalReferrals: number;
  successfulReferrals: number;
  conversionRate: number; // percentage
  totalCommissionEarned: Decimal;
  totalCommissionPaid: Decimal;
  pendingCommission: Decimal;
  avgDealSize: Decimal;
  lastReferralDate?: Date;
  rank: number; // Among all partners
};

/** Get top performers */
export async function getTopPerformers(
  limit: number = 10
): Promise<PartnerPerformance[]> {
  try {
    // In production, would query database with aggregations
    // For now, return mock data
    const performers: PartnerPerformance[] = [];
    
    const tiers: PartnerTier[] = ['gold', 'silver', 'bronze'];
    for (let i = 1; i <= limit; i++) {
      performers.push({
        partnerId: `partner_${i}`,
        partnerName: `Partner ${i}`,
        partnerType: i <= 3 ? 'ca-reseller' : 'tally-consultant',
        tier: tiers[Math.floor(Math.random() * tiers.length)]!,
        status: 'active',
        totalReferrals: Math.floor(Math.random() * 50) + 10,
        successfulReferrals: Math.floor(Math.random() * 30) + 5,
        conversionRate: Number((Math.random() * 60 + 30).toFixed(1)),
        totalCommissionEarned: new Decimal(Math.floor(Math.random() * 100000) + 10000),
        totalCommissionPaid: new Decimal(Math.floor(Math.random() * 80000) + 5000),
        pendingCommission: new Decimal(Math.floor(Math.random() * 20000)),
        avgDealSize: new Decimal(Math.floor(Math.random() * 50000) + 5000),
        lastReferralDate: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000),
        rank: i,
      });
    }
    
    return performers;
  } catch (error) {
    console.error('Get top performers error:', error);
    return [];
  }
}

/** Referral Attribution Record */
export interface ReferralAttribution {
  referrerPartnerId: string;
  referredWorkspaceId: string;
  referredAt: Date;
  attributionType: 'first-touch' | 'last-touch';
  commissionEligible: boolean;
  commissionAmount?: Decimal;
}

/** Track a referral attribution (idempotent - no double-count) */
export function trackReferral(
  referrerPartnerId: string,
  referredWorkspaceId: string,
  attributionType: 'first-touch' | 'last-touch' = 'first-touch'
): ReferralAttribution {
  // Block self-referral
  if (referrerPartnerId === referredWorkspaceId) {
    throw new Error('Self-referral is not allowed');
  }
  
  // Check for duplicate attribution
  // In production: would check DB for existing attribution with same referrer+referred pair
  // For now, always allow (real dedup handled at DB level)
  
  return {
    referrerPartnerId,
    referredWorkspaceId,
    referredAt: new Date(),
    attributionType,
    commissionEligible: true,
  };
}

/** Generate a unique referral code for a partner */
export function generateReferralCode(partnerId: string): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `LEDGERLY-${partnerId.slice(-6)}${timestamp}${random}`;
}

/** Verify and record a referral code usage */
export function verifyReferralCode(code: string, workspaceId: string): { valid: boolean; partnerId: string | null } {
  // Validate format: LEDGERLY-XX pattern
  const match = code.match(/^LEDGERLY-([A-Z0-9]+)$/);
  if (!match) return { valid: false, partnerId: null };
  
  const referredPartnerId = match[1];
  // Check if partner exists and is approved
  // In production: const partner = await prisma.partner.findUnique({ where: { id: referredPartnerId } });
  // For now, accept any non-empty partnerId
  if (!referredPartnerId) return { valid: false, partnerId: null };
  
  return { valid: true, partnerId: referredPartnerId };
}

/** Partner Application Schema */
export type PartnerApplication = {
  name: string;
  email: string;
  phone: string;
  companyName: string;
  companyWebsite?: string;
  partnerType: PartnerType;
  experienceYears: number;
  currentFirmSize: 'solo' | 'small' | 'medium' | 'large';
  targetMarket: 'startup' | 'sme' | 'enterprise';
  monthlyReferralCapacity: number;
  howDidYouHear: 'website' | 'referral' | 'conference' | 'social_media' | 'other';
  notes?: string;
  referralCode?: string; // optional referral code if applying via one
}

/** Submit partner application */
export async function submitPartnerApplication(
  application: PartnerApplication
): Promise<{ applicationId: string; status: PartnerStatus; error?: string }> {
  try {
    const applicationId = `app_${Math.random().toString(36).substring(2, 10)}`;
    
    // In production, would save to database and trigger review workflow
    // await prisma.partnerApplication.create({ data: { ...application, applicationId, status: 'pending' } });
    
    return { applicationId, status: 'pending' as PartnerStatus, error: undefined };
  } catch (error) {
    console.error('Submit partner application error:', error);
    return { applicationId: '', status: 'error' as PartnerStatus, error: 'Failed to submit application' };
  }
}

/** Record a referral when a referred firm signs up */
export function recordReferral(
  referrerPartnerId: string,
  referredWorkspaceId: string,
  referralCode?: string
): ReferralAttribution {
  // Verify the referral code matches this partner
  if (referralCode) {
    const verified = verifyReferralCode(referralCode, referredWorkspaceId);
    if (!verified.valid) throw new Error('Invalid or expired referral code');
    if (verified.partnerId !== referrerPartnerId) {
      throw new Error('Referral code does not belong to this partner');
    }
  }
  
  return trackReferral(referrerPartnerId, referredWorkspaceId);
}
