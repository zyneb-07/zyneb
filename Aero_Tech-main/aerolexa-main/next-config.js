const path = require('path');

/** 
 * Next.js configuration for module path aliases (@/...). 
 * The tsconfig.json already has " @/*": ["./*"] for TypeScript, 
 * but Next.js webpack needs explicit aliases for build time resolution.
 */
module.exports = {
  reactStrictMode: true,
  swcMinify: true,
  webpack: (config, { isServer, dev }) => {
    // Resolve @/ aliases for both server and client/bundler
    if (!isServer || dev) {
      config.resolve.alias['@'] = path.join(__dirname);
      config.resolve.alias['@/'] = path.join(__dirname);
      // Also resolve common sub-paths
      config.resolve.alias['@/components'] = path.join(__dirname, 'app/components');
      config.resolve.alias['@/lib'] = path.join(__dirname, 'lib');
      config.resolve.alias['@/app'] = path.join(__dirname, 'app');
    }
    return config;
  },
};
