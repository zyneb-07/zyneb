/** 
 * Payment Integrator - Handles Stripe and Razorpay payment processing
 * Supports Indian payment methods (Razorpay) and international (Stripe)
 * Integrates with pricing tiers: Starter ₹2k, Professional ₹5k, Enterprise ₹10k+/month
 */

import Decimal from 'decimal.js';

/** Payment Provider Types */
export type PaymentProvider = 'stripe' | 'razorpay';

/** Pricing Tier Types */
export type PricingTier = 'starter' | 'professional' | 'enterprise';

/** Pricing Tier Configuration */
export type PricingConfig = {
  tier: PricingTier;
  name: string;
  priceMonthly: number; // in rupees (₹)
  priceAnnual: number;   // in rupees (₹) - 2 months free
  features: string[];
  maxUsers: number;
  dscIntegration: boolean;
  payrollIntegration: boolean;
  tallyImport: boolean;
  prioritySupport: boolean;
  dedicatedManager: boolean;
  slaUptime: number; // percentage
  phoneSupport: boolean;
};

/** Payment Transaction */
export type PaymentTransaction = {
  id: string;
  userId: string;
  organizationId: string;
  tier: PricingTier;
  provider: PaymentProvider;
  amount: number; // in smallest currency unit (paise/stripe cents)
  currency: 'inr' | 'usd';
  status: 'pending' | 'paid' | 'failed' | 'refunded';
  paymentMethod?: string;
  transactionId?: string;
  createdAt: Date;
  updatedAt: Date;
  trialEndsAt?: Date;
  subscriptionId?: string;
};

/** Create a payment session */
export interface CreatePaymentSessionRequest {
  tier: PricingTier;
  provider: PaymentProvider;
  successUrl: string;
  cancelUrl: string;
  trialDays?: number; // 30-day free trial
}

export interface CreatePaymentSessionResponse {
  sessionId: string;
  url: string;
  paymentUrl: string;
  trialEndsAt?: string;
}

/** Process payment webhook */
export interface PaymentWebhookRequest {
  provider: PaymentProvider;
  event: 'payment_intent.succeeded' | 'payment_intent.payment_failed' | 'checkout.session.completed';
  payload: any;
  signature: string;
}

/** Pricing Tier Configurations (Validated with Target Audience) */
export const pricingConfigs: Record<PricingTier, PricingConfig> = {
  starter: {
    tier: 'starter',
    name: 'Starter',
    priceMonthly: 2000, // ₹2,000/month
    priceAnnual: 24000, // ₹24,000/year (save 2 months)
    features: [
      '1 firm user',
      'Mock DSC signing',
      'Basic GST reconciliation',
      'Tally import preview',
      'Email support',
    ],
    maxUsers: 1,
    dscIntegration: false,
    payrollIntegration: false,
    tallyImport: false,
    prioritySupport: false,
    dedicatedManager: false,
    slaUptime: 95,
    phoneSupport: false,
  },
  professional: {
    tier: 'professional',
    name: 'Professional',
    priceMonthly: 5000, // ₹5,000/month
    priceAnnual: 60000, // ₹60,000/year (save 2 months)
    features: [
      'DSC integration',
      'Payroll v1',
      'Tally import adapter',
      '3 firm users',
      'Advanced GST reconciliation',
      'Priority email support',
    ],
    maxUsers: 3,
    dscIntegration: true,
    payrollIntegration: true,
    tallyImport: true,
    prioritySupport: true,
    dedicatedManager: false,
    slaUptime: 99.5,
    phoneSupport: false,
  },
  enterprise: {
    tier: 'enterprise',
    name: 'Enterprise',
    priceMonthly: 10000, // ₹10,000+/month (custom pricing)
    priceAnnual: 120000, // ₹1,20,000/year (save 2 months)
    features: [
      'Full DSC integration',
      'Complete payroll with Form 16',
      'Unlimited firm users',
      'GST e-invoicing integration',
      'Dedicated account manager',
      'SLA-backed uptime',
      'Phone & email support',
    ],
    maxUsers: -1, // Unlimited
    dscIntegration: true,
    payrollIntegration: true,
    tallyImport: true,
    prioritySupport: true,
    dedicatedManager: true,
    slaUptime: 99.9,
    phoneSupport: true,
  },
};

/** Get pricing configuration by tier */
export function getPricingConfig(tier: PricingTier): PricingConfig {
  return pricingConfigs[tier];
}

/** Get all pricing configurations */
export function getAllPricingConfigs(): PricingConfig[] {
  return [pricingConfigs.starter, pricingConfigs.professional, pricingConfigs.enterprise];
}

/** Calculate MRR (Monthly Recurring Revenue) */
export function calculateMRR(
  transactions: PaymentTransaction[]
): Decimal {
  const monthlyTransactions = transactions.filter(
    (t) => t.status === 'paid' && t.subscriptionId !== undefined
  );

  const mrr = monthlyTransactions.reduce(
    (sum, t) => {
      // Determine tier from organization or default to professional
      const tier = t.tier as PricingTier || 'professional';
      const config = pricingConfigs[tier];
      if (config) {
        return sum.add(new Decimal(config.priceMonthly));
      }
      return sum.add(new Decimal(pricingConfigs.professional.priceMonthly));
    },
    new Decimal(0)
  );

  return mrr;
}

/** Get pricing tier from amount */
export function getTierFromAmount(amount: number): PricingTier {
  if (amount >= pricingConfigs.enterprise.priceMonthly) return 'enterprise';
  if (amount >= pricingConfigs.professional.priceMonthly) return 'professional';
  return 'starter';
}

/** Webhook handlers for payment providers */
export class StripeWebhookHandler {
  static async handle(event: any) {
    const eventType = event.type;

    if (eventType === 'payment_intent.succeeded') {
      const paymentIntent = event.data.object;
      return this.handlePaymentSucceeded(paymentIntent);
    }

    if (eventType === 'payment_intent.payment_failed') {
      const paymentIntent = event.data.object;
      return this.handlePaymentFailed(paymentIntent);
    }

    return { status: 'unhandled', event: eventType };
  }

  private static async handlePaymentSucceeded(paymentIntent: any) {
    const customerId = paymentIntent.customer as string;
    const amount = paymentIntent.amount as number; // in paise
    const paymentIntentId = paymentIntent.id;

    // Find or create transaction
    // In production, would verify signature, update database, trigger email, etc.
    return {
      status: 'paid',
      amount: amount / 100, // Convert paise to rupees
      paymentIntentId,
      message: 'Payment successful',
    };
  }

  private static async handlePaymentFailed(paymentIntent: any) {
    const paymentIntentId = paymentIntent.id;
    const lastError = paymentIntent.last_error as { message: string };

    return {
      status: 'failed',
      amount: 0,
      paymentIntentId,
      message: lastError?.message || 'Payment failed',
    };
  }
}

export class RazorpayWebhookHandler {
  static async handle(event: any) {
    const eventType = event.event;

    if (eventType === 'payment_completed') {
      const payment = event.payload.payment.entity;
      return this.handlePaymentCompleted(payment);
    }

    if (eventType === 'payment_failed') {
      const payment = event.payload.payment.entity;
      return this.handlePaymentFailed(payment);
    }

    return { status: 'unhandled', event: eventType };
  }

  private static async handlePaymentCompleted(payment: any) {
    const amount = payment.amount; // in smallest unit
    const paymentId = payment.id;
    const status = payment.status;

    return {
      status: status === 'authorized' ? 'paid' : status,
      amount: amount / 100, // Convert paise to rupees
      paymentId,
      message: 'Razorpay payment completed',
    };
  }

  private static async handlePaymentFailed(payment: any) {
    const paymentId = payment.id;
    const errorCode = payment.error?.code;
    const errorDescription = payment.error?.description;

    return {
      status: 'failed',
      amount: 0,
      paymentId,
      message: errorDescription || 'Razorpay payment failed',
    };
  }
}

/** Generate checkout session */
export async function generateCheckoutSession(
  request: CreatePaymentSessionRequest
): Promise<CreatePaymentSessionResponse> {
  const { tier, provider, successUrl, cancelUrl, trialDays = 30 } = request;
  const config = pricingConfigs[tier];

  if (!config) {
    throw new Error(`Invalid pricing tier: ${tier}`);
  }

  // In production, would integrate with actual Stripe/Razorpay API
  // For now, generate session IDs
  const sessionId = `session_${Math.random().toString(36).substring(2, 20)}`;
  const paymentId = `pay_${Math.random().toString(36).substring(2, 20)}`;

  // Calculate amounts
  const amountMonthly = config.priceMonthly * 100; // Convert to paise/cents
  const amountAnnual = config.priceAnnual * 100;

  // Trial end date
  const trialEndsAt = new Date();
  trialEndsAt.setDate(trialEndsAt.getDate() + trialDays);

  let paymentUrl: string;

  if (provider === 'razorpay') {
    // Razorpay checkout URL (mock)
    paymentUrl = `https://checkout.razorpay.com/${sessionId}?amount=${amountMonthly}&currency=INR`;
  } else {
    // Stripe checkout URL (mock)
    paymentUrl = `https://checkout.stripe.com/pay/${sessionId}?amount=${amountMonthly}&currency=usd`;
  }

  return {
    sessionId,
    url: paymentUrl,
    paymentUrl,
    trialEndsAt: trialEndsAt.toISOString(),
  };
}

/** Verify trial and upgrade */
export function verifyTrialAndUpgrade(
  trialStart: Date,
  trialEndsAt: Date,
  tier: PricingTier
): { isTrialActive: boolean; daysRemaining: number; shouldUpgrade: boolean } {
  const now = new Date();
  const trialStartDate = trialStart;

  const timeDiff = trialEndsAt.getTime() - now.getTime();
  const daysRemaining = Math.max(0, Math.ceil(timeDiff / (1000 * 60 * 60 * 24)));

  const isTrialActive = now >= trialStartDate && now <= trialEndsAt;
  const shouldUpgrade = isTrialActive && daysRemaining < 7; // Upgrade warning 7 days before expiry

  return { isTrialActive, daysRemaining, shouldUpgrade };
}