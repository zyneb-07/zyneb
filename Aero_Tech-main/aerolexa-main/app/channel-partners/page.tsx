"use client"
/** 
 * Channel Partners Page - Partner program for CA firms, consultants, and providers
 * Showcase partner tiers, benefits, and application process
 */

import Decimal from 'decimal.js';
import React, { useEffect, useState } from 'react';

import { valuePropositions, messaging } from '@/app/brand/positioning';
import {
  commissionStructures,
  calculateCommission,
  getTopPerformers,
  type PartnerType,
  type PartnerTier,
  type PartnerPerformance,
} from '@/lib/server/channel-partner';

/** Partner Type Display Names */
const partnerTypeLabels: Record<PartnerType, { label: string; description: string }> = {
  'ca-reseller': {
    label: 'CA Firm Reseller',
    description: 'Refer CA firms to Ledgerly, earn 5-15% commission on first-year subscriptions'
  },
  'tally-consultant': {
    label: 'Tally Consultant',
    description: 'Implement Tally migrations to Ledgerly, earn ₹2,000-₹5,000 per implementation'
  },
  'gst-practitioner': {
    label: 'GST Practitioner',
    description: 'Recommend Ledgerly to clients, earn 10-20% of client filing fees'
  },
  'dsc-provider': {
    label: 'DSC Provider',
    description: 'Integrate with DSC signing, earn 10-20% of first-year DSC revenue'
  },
};

/** Partner Tier Display Names */
const tierLabels: Record<PartnerTier, { label: string; badge: string; minReferrals: number }> = {
  bronze: { label: 'Bronze', badge: 'Entry', minReferrals: 0 },
  silver: { label: 'Silver', badge: 'Growing', minReferrals: 5 },
  gold: { label: 'Gold', badge: 'Elite', minReferrals: 15 },
  platinum: { label: 'Platinum', badge: 'Exclusive', minReferrals: 30 },
};

/** Channel Partners Component */
export default function ChannelPartnersPage() {
  const [partners, setPartners] = useState<PartnerPerformance[]>([]);
  const [topPerformers, setTopPerformers] = useState<PartnerPerformance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch top performers
  useEffect(() => {
    const fetchTopPerformers = async () => {
      try {
        const performers = await getTopPerformers(10);
        setTopPerformers(performers);
        // Also set as featured partners
        setPartners(performers);
      } catch (err: any) {
        setError(err.message || 'Failed to fetch partner data');
      } finally {
        setLoading(false);
      }
    };

    fetchTopPerformers();
  }, []);

  // Calculate commission example
  const { commission, structure } = calculateCommission(
    'ca-reseller' as PartnerType,
    'gold' as PartnerTier,
    new Decimal(5000) // ₹5,000/mo subscription
  );

  return (
    <div className="max-w-7xl mx-auto p-4">
      {/* Header */}
      <header className="mb-8">
        <h1 className="text-3xl font-bold text-neutral-900 mb-2">
          {messaging.headline}
        </h1>
        <p className="text-lg text-neutral-600">
          {messaging.subheadline}
        </p>
      </header>

      {/* Value Propositions */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {valuePropositions.map((prop, index) => (
          <div 
            key={index} 
            className="bg-neutral-50 rounded-lg p-4 border-l-4 border-primary hover:bg-neutral-100 transition-colors"
          >
            <div className="flex items-start">
              <span 
                className="text-2xl font-bold text-primary flex-shrink-0"
              >
                {index + 1}
              </span>
              <div className="ml-3 flex-1">
                <h3 className="font-medium text-neutral-900">{prop.title}</h3>
                <p className="text-sm text-neutral-500">{prop.description}</p>
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* Commission Calculator */}
      <section className="mb-8 rounded-lg p-6 border border-neutral-200">
        <h2 className="font-bold text-neutral-900 mb-4">Earn Commissions</h2>
        
        <div className="grid grid-cols-2 gap-4 mb-4">
          <div>
            <p className="text-sm text-neutral-500">Subscription Tier</p>
            <select 
              onChange={(e) => {
                const tier = e.target.value as PartnerTier;
                const sub = new Decimal(5000); // Base subscription
                const { commission: calcComm, structure: calcStruct } = calculateCommission(
                  'ca-reseller' as PartnerType,
                  tier,
                  sub
                );
                // Update display logic would go here
              }}
            >
              <option value="bronze">Bronze</option>
              <option value="silver">Silver</option>
              <option value="gold" selected>Gold</option>
              <option value="platinum">Platinum</option>
            </select>
          </div>
          <div>
            <p className="text-sm text-neutral-500">Monthly Subscription</p>
            <input 
              type="number" 
              value="5000"
              onChange={(e) => {
                const amount = new Decimal(Number(e.target.value));
                const { commission: calcComm, structure: calcStruct } = calculateCommission(
                  'ca-reseller' as PartnerType,
                  'gold' as PartnerTier,
                  amount
                );
                // Update display
              }}
              className="border rounded p-2"
              min="1000"
              max="50000"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-neutral-200">
          <p className="text-sm text-neutral-500">Annual Commission Earned</p>
          <p className="text-2xl font-bold text-primary">
            ₹{commission.toString()} per referred firm per year
          </p>
          <p className="text-xs text-neutral-500">
            Based on {structure.tier} tier, {structure.commissionRate}% commission rate
          </p>
        </div>
      </section>

      {/* Partner Tiers */}
      <section className="mb-8">
        <h2 className="font-bold text-neutral-900 mb-6">Partner Tiers</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {(Object.keys(tierLabels) as PartnerTier[]).map((tier) => (
            <div 
              key={tier} 
              className="bg-neutral-50 rounded-lg p-4 border-l-4 border-${tier === 'gold' ? 'primary' : tier === 'silver' ? 'amber' : 'neutral'}"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="font-medium text-neutral-900">{tierLabels[tier].label}</span>
                <span className="text-xs font-bold bg-${tier === 'gold' ? 'primary' : tier === 'silver' ? 'amber' : 'neutral'}-100 text-${tier === 'gold' ? 'primary' : tier === 'silver' ? 'amber' : 'neutral'}-800 px-2 py-1 rounded">{tierLabels[tier].badge}</span>
              </div>
              <p className="text-sm text-neutral-500">{tierLabels[tier].minReferrals}+ referrals minimum</p>
              <p className="text-xs text-neutral-500">Commission: {commissionStructures['ca-reseller']?.find(s => s.tier === tier)?.commissionRate}%</p>
              <p className="text-xs text-neutral-500">Payout: {tierLabels[tier].minReferrals >= 15 ? 'Monthly' : 'Quarterly'}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Partner Type Benefits */}
      <section className="mb-8">
        <h2 className="font-bold text-neutral-900 mb-6">Become a Partner</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.keys(partnerTypeLabels).map((type) => (
            <div 
              key={type} 
              className="bg-neutral-50 rounded-lg p-4 border-h border-neutral-200 hover:border-primary transition-colors"
            >
              <h3 className="font-medium text-neutral-900 mb-2">{partnerTypeLabels[type as PartnerType].label}</h3>
              <p className="text-sm text-neutral-500">{partnerTypeLabels[type as PartnerType].description}</p>
              <ul className="list-disc pl-5 text-sm text-neutral-400 space-y-1">
                <li>Commission on referrals</li>
                <li>Marketing support</li>
                <li>Dedicated partner manager (Gold+)</li>
                <li>Early access to features</li>
                <li>Co-branded resources</li>
              </ul>
              <div className="mt-3 pt-3 border-t border-neutral-200">
                <a 
                  href="/apply-partner"
                  className="text-primary hover underline text-sm font-medium"
                >
                  Apply Now →
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Top Performers */}
      {topPerformers.length > 0 && (
        <section className="mb-8">
          <h2 className="font-bold text-neutral-900 mb-6">Top Performers</h2>
          <div className="overflow-x-auto">
            <table className="w-full table-auto text-sm rounded-lg">
              <thead>
                <tr className="bg-neutral-50 text-left text-xs text-neutral-500 uppercase">
                  <th className="py-3">Rank</th>
                  <th className="py-3">Partner</th>
                  <th className="py-3">Type</th>
                  <th className="py-3">Referrals</th>
                  <th className="py-3">Conversion</th>
                  <th className="py-3">Commission Earned</th>
                </tr>
              </thead>
              <tbody>
                {topPerformers.map((p, i) => (
                  <tr key={p.partnerId} className="border-b transition-colors hover:bg-neutral-50">
                    <td className="py-3 font-medium">{p.rank}</td>
                    <td className="py-3 font-medium">{p.partnerName}</td>
                    <td className="py-3">
                      {partnerTypeLabels[p.partnerType].label}
                    </td>
                    <td className="py-3">{p.totalReferrals}</td>
                    <td className="py-3">
                      <div className="w-24 bg-neutral-200 rounded-full h-2">
                        <div 
                          className="bg-primary h-2 rounded-full"
                          style={{ width: p.conversionRate + '%' }}
                        ></div>
                      </div>
                      {p.conversionRate.toFixed(1)}%
                    </td>
                    <td className="py-3 text-primary font-medium">₹{p.totalCommissionEarned.toString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Application Form */}
      <section className="pt-8 border-t border-neutral-200">
        <h2 className="font-bold text-neutral-900 mb-6">Apply to Become a Partner</h2>
        <p className="text-neutral-500 mb-6">
          Join our partner program and start earning commissions on referrals. 
          Approved partners gain access to our partner portal, marketing materials, 
          and dedicated support.
        </p>
        
        <form className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-600 mb-2">
                Full Name
              </label>
              <input 
                type="text" 
                required
                className="w-full border rounded p-2 focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="Your full name"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-600 mb-2">
                Email
              </label>
              <input 
                type="email" 
                required
                className="w-full border rounded p-2 focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="your.email@example.com"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-600 mb-2">
                Phone Number
              </label>
              <input 
                type="tel" 
                className="w-full border rounded p-2 focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="+91-9876543210"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-600 mb-2">
              Company
              </label>
              <input 
                type="text" 
                className="w-full border rounded p-2 focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="Your company name"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-600 mb-2">
                Partner Type
              </label>
              <select className="w-full border rounded p-2 focus:outline-none focus:ring-2 focus:ring-primary">
                <option value="ca-reseller">CA Firm Reseller</option>
                <option value="tally-consultant">Tally Consultant</option>
                <option value="gst-practitioner">GST Practitioner</option>
                <option value="dsc-provider">DSC Provider</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-600 mb-2">
                Experience (years)
              </label>
              <input 
                type="number" 
                min="0" 
                max="50"
                className="w-full border rounded p-2 focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="0"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-600 mb-2">
              Monthly Referral Capacity
              <span className="text-xs text-neutral-500">(# of firms per month)</span>
            </label>
            <input 
              type="number" 
              min="0" 
              max="50"
              className="w-full border rounded p-2 focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="5"
            />
          </div>
          <button 
            type="submit"
            className="w-full bg-primary text-white font-medium py-3 rounded hover:bg-#059669 transition-colors"
          >
            Submit Application
          </button>
        </form>
      </section>
    </div>
  );
}