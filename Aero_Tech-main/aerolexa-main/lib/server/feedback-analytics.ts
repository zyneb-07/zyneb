/// Feedback Analytics
/// CSAT/NPS collection, triage, and closed-loop reporting

import { Feedback } from "@/generated/prisma/client"

export type FeedbackCategory = 
  | "usability" 
  | "feature-request" 
  | "bug-report" 
  | "complaint" 
  | "praise" 
  | "other"

export type FeedbackSentiment = "positive" | "neutral" | "negative"

export interface FeedbackSubmission {
  id: string
  userId: string
  category: FeedbackCategory
  sentiment: FeedbackSentiment
  score?: number  // CSAT score (1-5) or NPS score (-100 to 100)
  reason?: string
  journey?: string  // user journey step
  linkedTicketId?: string
  createdAt: Date
  respondedToAt?: Date
  resolvedAt?: Date
  status: "submitted" | "in-reply" | "shipped" | "closed"
  consentGiven: boolean
}

/// CSAT survey eligibility
export const CSAT_ELIGIBILITY = {
  /// Eligible after ticket resolution
  afterTicketResolution: true,
  
  /// Eligible after period of use (e.g., 30 days)
  afterUsagePeriod: 30,
  
  /// Minimum time between surveys (to prevent fatigue)
  minIntervalDays: 30,
  
  /// Maximum surveys per user per month
  maxPerMonth: 3,
}

/// NPS collection settings
export const NPS_SETTINGS = {
  /// When to ask for NPS (in days after onboarding)
  askAfterDays: 90,
  
  /// Frequency of NPS requests
  maxPerQuarter: 1,
  
  /// Incentive for completing NPS
  incentive: "feature-preview-access",
}

/// Feedback triage board
export interface TriageItem {
  feedbackId: string
  owner: string  // user or team
  status: "unassigned" | "in-progress" | "shipped" | "closed"
  shippedAt?: Date
  closureResponseSent: boolean
  reason?: string
}

/// Close the loop - send response when item ships
export const closeTheLoop = async (
  feedbackId: string,
  shippedFeature: string,
  responseText: string
) => {
  // Update feedback record
  // Send response to user
  // Mark as shipped in triage board
  // Track closure
  return {
    feedbackId,
    shippedFeature,
    responseSent: true,
    responseText,
    closedAt: new Date(),
  }
}

/// Report NPS/CSAT by cohort
export interface CohortReport {
  cohort: string  // e.g., "free-tier", "firm-plan", "region:US"
  sampleSize: number
  csatScore: number  // average 1-5
  npsScore: number
  responseRate: number  // percentage of eligible users who responded
  themes: string[]  // top mentioned themes
  shippedItems: string[]  // features that responded to
}

/// Submit feedback
export const submitFeedback = async (
  userId: string,
  category: FeedbackCategory,
  sentiment: FeedbackSentiment,
  score?: number,
  reason?: string,
  journey?: string,
  consentGiven: boolean = false
) => {
  // Create feedback record
  // Check eligibility
  // Return feedback ID
  return {
    id: crypto.randomUUID(),
    userId,
    category,
    sentiment,
    score,
    reason,
    journey,
    consentGiven,
    status: "submitted",
    createdAt: new Date(),
  }
}

/// eligibility check
export const isEligibleForCSAT = (
  lastInteraction: Date,
  maxIntervalDays: number = CSAT_ELIGIBILITY.minIntervalDays
): boolean => {
  const now = new Date()
  const diffDays = Math.round((now.getTime() - lastInteraction.getTime()) / 86400000)
  return diffDays >= maxIntervalDays
}

/// Get consent status
export const checkConsent = (userConsents: boolean[]): boolean => {
  // Check if user has given consent for feedback collection
  return userConsents.includes(true)
}