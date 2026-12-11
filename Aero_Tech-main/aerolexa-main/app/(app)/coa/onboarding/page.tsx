"use client"
/** 
 * Onboarding Page - Main entry point for interactive walkthrough
 * Part of P3: Double-Entry Learning Curve improvement
 * Features: interactive stepper, tooltips, sample dataset clearly marked as test data
 */

import OnboardingStepper from './step-by-step';

export default function CoaOnboardingPage() {
  return (
    <div>
      <OnboardingStepper />
    </div>
  );
}