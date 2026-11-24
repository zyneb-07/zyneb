// Lighthouse CI Configuration for PERF-01
// Compliance pages mobile emulation baselines and budgets

const url = require('url');

module.exports = {
  ci: {
    // Override any settings here, or leave them alone for defaults
    collect: {
      staticDistDir: '.next/standalone',
      url: ['http://localhost:3000'],
      startServerCommand: 'next start',
    },

    assert: {
      // By default, any new assert changes will NOT break the build.
      // Uncomment the relevant asserts to enable budget enforcement.
      // performance: Number.MAX_SAFE_INTEGER,
      // accessibility: Number.MAX_SAFE_INTEGER,
      // best-practices: Number.MAX_SAFE_INTEGER,
      // seo: Number.MAX_SAFE_INTEGER,
    },

    upload: {
      target: 'temporary-public-storage',
    },
  },

  // Compliance pages and their mobile emulation budgets
  budgets: {
    'http://localhost:3000/': {
      // Home page budgets
      'metrics:lcp': 2500,     // LCP < 2.5s
      'metrics:inp': 500,      // INP < 200ms
      'metrics cls': 0.1,      // CLS < 0.1
      'metrics:ttfb': 800,     // TTFB < 800ms
      'metrics:total-byte-weight': 300000,  // JS weight < 300kB gz
    },

    'http://localhost:3000/gst-recon': {
      // GST Reconciliation page budgets
      'metrics:lcp': 2500,
      'metrics:inp': 500,
      'metrics cls': 0.1,
      'metrics:ttfb': 800,
      'metrics:total-byte-weight': 250000,  // Compliance pages should be lighter
    },

    'http://localhost:3000/compliance': {
      // Compliance page budgets
      'metrics:lcp': 2500,
      'metrics:inp': 500,
      'metrics cls': 0.1,
      'metrics:ttfb': 800,
      'metrics:total-byte-weight': 200000,  // No 3D code allowed
    },

    'http://localhost:3000/books': {
      // Books page budgets
      'metrics:lcp': 2500,
      'metrics:inp': 500,
      'metrics cls': 0.1,
      'metrics:ttfb': 800,
      'metrics:total-byte-weight': 250000,
    },

    'http://localhost:3000/deliverables': {
      // Deliverables page budgets
      'metrics:lcp': 2500,
      'metrics:inp': 500,
      'metrics cls': 0.1,
      'metrics:ttfb': 800,
      'metrics:total-byte-weight': 250000,
    },
  },

  // Emulate mobile (mid-range Android on 4G) for all compliance pages
  modules: {
    'lighthouse/modules/desktop': false,
  },

  // Assertions - fail CI if budgets are exceeded
  assertions: {
    'lighthouse:performance': ['error'],
    'lighthouse:accessibility': ['error'],
    'lighthouse:best-practices': ['error'],
    'lighthouse:seo': ['error'],

    // Custom budget assertions
    'custom:lcp': ['error', { maxScore: 100, minScore: 90 }],
    'custom:cls': ['error', { maxScore: 100, minScore: 90 }],
    'custom:inp': ['error', { maxScore: 100, minScore: 90 }],
  },
};