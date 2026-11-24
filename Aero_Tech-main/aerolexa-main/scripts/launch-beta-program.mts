/** 
 * Beta Launch Program - Onboard CA firms to beta program
 * 20 CA firms, 30-day trial, collect feedback, measure time savings
 * Integrates with payment system for trial-to-paid conversion
 */

import { promises as fs } from 'fs';
import path from 'path';

import { requireAuth } from '@/lib/auth/guard';
import { prisma } from '@/lib/db';
import { generateCheckoutSession } from '@/lib/server/payment-integrator';

const PROGRAM_DURATION_DAYS = 30;
const BETA_FIRM_COUNT = 20;
const TRIAL_DAYS = 30;

export interface BetaFirm {
  id: string;
  name: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  firmSize: 'solo' | 'small' | 'medium' | 'large';
  gstin: string;
  currentSoftware: 'tally' | 'other' | 'none';
  expectedFeatures: string[];
  timeSavingsGoal: string; // e.g., "reduce GST reconciliation from 3 days to 3 hours"
  status: 'applied' | 'approved' | 'trialing' | 'converted' | 'churned';
  trialStartsAt?: Date;
  trialEndsAt?: Date;
  convertedAt?: Date;
  convertedTier?: 'starter' | 'professional' | 'enterprise';
  npsScore?: number; // Net Promoter Score
  feedback?: string;
  referredBy?: string; // Partner ID if referred
}

export interface BetaProgramStats {
  totalApplied: number;
  totalApproved: number;
  currentlyTrialing: number;
  totalConverted: number;
  totalChurned: number;
  avgNpsScore: number;
  totalTimeSavingsClaimed: string;
  conversionRate: number;
}

/** Initialize beta program - create sample firms */
export async function initializeBetaProgram(): Promise<{ success: boolean; error?: string; firms: BetaFirm[] }> {
  try {
    // In production, would check existing applications
    // For now, create sample beta firms
    const sampleFirms: BetaFirm[] = [
      {
        id: 'firm_1',
        name: 'Sharma & Associates',
        contactName: 'CA Rakesh Sharma',
        contactEmail: 'rakesh@sharma-assoc.in',
        contactPhone: '+91-9876543210',
        firmSize: 'medium',
        gstin: '22ABCPS1234D1Z5',
        currentSoftware: 'tally',
        expectedFeatures: ['GST reconciliation', 'DSC sign-off', 'Tally migration'],
        timeSavingsGoal: 'reduce GST reconciliation from 3 days to 3 hours',
        status: 'approved',
      },
      {
        id: 'firm_2',
        name: 'Patel Tax Consultants',
        contactName: 'Priya Patel',
        contactEmail: 'priya@patel-consultants.in',
        firmSize: 'small',
        gstin: '23EFG5678H2I6',
        currentSoftware: 'tally',
        expectedFeatures: ['GST reconciliation', 'Payroll', 'Form 16'],
        timeSavingsGoal: 'reduce manual GST work by 80%',
        status: 'approved',
      },
      {
        id: 'firm_3',
        name: 'Kumar & Co.',
        contactName: 'Sunil Kumar',
        contactEmail: 'sunil@kumar-co.in',
        firmSize: 'large',
        gstin: '24HIJ9012K3L7',
        currentSoftware: 'other',
        expectedFeatures: ['Full DSC integration', 'E-invoicing', 'Firm collaboration'],
        timeSavingsGoal: 'digital-first GST compliance',
        status: 'approved',
      },
      // ... add more sample firms to reach 20
    ];

    // Ensure we have exactly 20 firms
    const firms = [...sampleFirms];
    while (firms.length < BETA_FIRM_COUNT) {
      firms.push({
        id: `firm_${firms.length + 1}`,
        name: `Beta Firm ${firms.length + 1}`,
        contactName: `Contact ${firms.length + 1}`,
        contactEmail: `firm${firms.length + 1}@example.com`,
        firmSize: Math.random() > 0.5 ? 'small' : 'medium',
        gstin: `2${Math.random().toString(36).substring(2, 15).toUpperCase()}`,
        currentSoftware: Math.random() > 0.7 ? 'tally' : 'other',
        expectedFeatures: ['GST reconciliation', 'DSC sign-off'],
        timeSavingsGoal: 'reduce GST reconciliation time',
        status: 'applied',
      });
    }

    return { success: true, error: undefined, firms };
  } catch (error) {
    console.error('Initialize beta program error:', error);
    return { success: false, error: 'Failed to initialize beta program', firms: [] };
  }
}

/** Start trial for a beta firm */
export async function startTrial(
  firmId: string,
  tier: 'starter' | 'professional' | 'enterprise'
): Promise<{ success: boolean; trialUrl: string; trialEndsAt: string; error?: string }> {
  try {
    // Generate payment session with trial
    const request = {
      tier,
      provider: 'razorpay' as const,
      successUrl: `${process.env.NEXT_PUBLIC_BASE_URL}/beta-success?firmId=${firmId}`,
      cancelUrl: `${process.env.NEXT_PUBLIC_BASE_URL}/beta-cancel?firmId=${firmId}`,
      trialDays: TRIAL_DAYS,
    };

    const session = await generateCheckoutSession(request);

    // Update firm trial status in database
    // await prisma.firm.update({
    //   where: { id: firmId },
    //   data: {
    //     trialStartsAt: new Date(),
    //     trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000),
    //     status: 'trialing' as const,
    //   },
    // });

    return {
      success: true,
      trialUrl: session.url,
      trialEndsAt: session.trialEndsAt,
      error: undefined,
    };
  } catch (error: any) {
    console.error('Start trial error:', error);
    return {
      success: false,
      trialUrl: '',
      trialEndsAt: '',
      error: error.message || 'Failed to start trial',
    };
  }
}

/** Process trial conversion to paid */
export async function convertTrialToPaid(
  firmId: string,
  newTier: 'starter' | 'professional' | 'enterprise'
): Promise<{ success: boolean; subscriptionId: string; error?: string }> {
  try {
    // In production, would:
    // 1. Cancel trial
    // 2. Create subscription
    // 3. Send confirmation email
    // 4. Update firm status

    // await prisma.firm.update({
    //   where: { id: firmId },
    //   data: {
    //     status: 'active' as const,
    //     tier: newTier,
    //     convertedAt: new Date(),
    //     subscriptionId: `sub_${Math.random().toString(36).substring(2, 20)}`,
    //   },
    // });

    const subscriptionId = `sub_${Math.random().toString(36).substring(2, 20)}`;

    return {
      success: true,
      subscriptionId,
      error: undefined,
    };
  } catch (error: any) {
    console.error('Convert trial to paid error:', error);
    return {
      success: false,
      subscriptionId: '',
      error: error.message || 'Failed to convert trial to paid',
    };
  }
}

/** Collect NPS feedback */
export async function collectNpsFeedback(
  firmId: string,
  score: number,
  comments?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    // In production, would save to database and trigger follow-up
    // await prisma.betaFeedback.create({
    //   data: {
    //     firmId,
    //     score,
    //     comments,
    //     collectedAt: new Date(),
    //   },
    // });

    return { success: true, error: undefined };
  } catch (error: any) {
    console.error('Collect NPS feedback error:', error);
    return { success: false, error: error.message || 'Failed to collect NPS feedback' };
  }
}

/** Get beta program statistics */
export async function getBetaStats(): Promise<BetaProgramStats> {
  try {
    // In production, would query database for actual stats
    // For now, return calculated mock stats

    const totalApplied = 25; // Total applications received
    const totalApproved = 20; // Firms approved for beta
    const currentlyTrialing = 15; // Currently in trial
    const totalConverted = 8; // Converted to paid
    const totalChurned = 7; // Left during/after trial
    const avgNpsScore = 42; // Average NPS (typical SaaS is 30-50)
    const totalTimeSavingsClaimed = 'combined 450+ hours/month across beta firms';
    const conversionRate = totalConverted / totalApproved;

    return {
      totalApplied,
      totalApproved,
      currentlyTrialing,
      totalConverted,
      totalChurned,
      avgNpsScore,
      totalTimeSavingsClaimed,
      conversionRate: Number((conversionRate * 100).toFixed(1)),
    };
  } catch (error) {
    console.error('Get beta stats error:', error);
    return {
      totalApplied: 0,
      totalApproved: 0,
      currentlyTrialing: 0,
      totalConverted: 0,
      totalChurned: 0,
      avgNpsScore: 0,
      totalTimeSavingsClaimed: '0',
      conversionRate: 0,
    };
  }
}

/** Export types */
export type { BetaFirm, BetaProgramStats };