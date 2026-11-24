/**
 * Validation Report API
 * 
 * Provides confidence threshold recommendations and validation reports
 * for bank statement matching results.
 * 
 * Thresholds:
 *   - Min auto-approval confidence: 0.7 (matches above this are auto-approved)
 *   - Review threshold: 0.5-0.7 (matches in this range require manual review)
 *   - Max auto-finalize: 0.9 (matches above 0.9 can be automatically finalized)
 */

import { NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { withOrganization } from '@/lib/server/tenant-db';

/**
 * Validation threshold configuration
 */
const VALIDATION_THRESHOLDS = {
  minAutoApproval: 0.7,     // Above this: auto-approve
  reviewMin: 0.5,           // Below this: reject, require manual review
  reviewMax: 0.7,           // Above this: acceptable for review
  maxAutoFinalize: 0.9,     // Above this: can auto-finalize without review
};

/**
 * GET - Get validation thresholds and settings
 */
export async function GET() {
  return NextResponse.json({
    thresholds: VALIDATION_THRESHOLDS,
    description: {
      minAutoApproval: 'Matches with confidence >= 0.7 are automatically approved',
      reviewMin: 'Matches with confidence 0.5-0.7 require manual review',
      reviewMax: 'Matches with confidence 0.5-0.7 are in the review zone',
      maxAutoFinalize: 'Matches with confidence >= 0.9 can be auto-finalized',
    },
    policy: {
      autoApprove: 'Confidence 0.7+',
      manualReview: 'Confidence 0.5-0.7',
      reject: 'Confidence < 0.5',
      autoFinalize: 'Confidence 0.9+',
    },
  });
}

/**
 * POST - Generate validation report for matching results
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { results, options, organizationId, userId } = body;

    // Auth guard: verify user belongs to organization
    const member = await withOrganization(organizationId, async (tx) =>
      tx.organizationMember.findFirst({
        where: { organizationId, userId },
      })
    );
    if (!member || !['OWNER', 'ADMIN'].includes(member.role)) {
      return NextResponse.json(
        { error: 'Forbidden: insufficient organization privileges' },
        { status: 403 }
      );
    }

    if (!results || !Array.isArray(results)) {
      return NextResponse.json(
        { error: 'results array is required' },
        { status: 400 }
      );
    }

    const thresholds = VALIDATION_THRESHOLDS;

    // Categorize each result based on confidence
    const categorized = results.map((result) => {
      const confidence = result.narrationScore || 0;

      let category: 'auto-approve' | 'manual-review' | 'reject' | 'auto-finalize';

      if (confidence >= thresholds.maxAutoFinalize) {
        category = 'auto-finalize';
      } else if (confidence >= thresholds.minAutoApproval) {
        category = 'auto-approve';
      } else if (confidence >= thresholds.reviewMin) {
        category = 'manual-review';
      } else {
        category = 'reject';
      }

      return {
        ...result,
        confidence,
        category,
        recommendation:
          category === 'auto-approve'
            ? 'Auto-approve this match'
            : category === 'auto-finalize'
            ? 'Auto-finalize this match'
            : category === 'manual-review'
            ? 'Review required - manual verification needed'
            : 'Reject - insufficient confidence',
      };
    });

    // Calculate summary statistics
    const summary = {
      total: results.length,
      autoApprove: categorized.filter((r) => r.category === 'auto-approve').length,
      manualReview: categorized.filter((r) => r.category === 'manual-review').length,
      reject: categorized.filter((r) => r.category === 'reject').length,
      autoFinalize: categorized.filter((r) => r.category === 'auto-finalize').length,
    };

    // Count by match type
    const byMatchType = {
      exact: categorized.filter((r) => r.referenceMatch).length,
      reference: categorized.filter((r) => !r.referenceMatch && r.narrationScore > 0).length,
      narrativity: categorized.length,
    };

    return NextResponse.json({
      thresholds: VALIDATION_THRESHOLDS,
      categorized,
      summary,
      byMatchType,
    });
  } catch (error: any) {
    console.error('Validation report error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to generate validation report' },
      { status: 500 }
    );
  }
}