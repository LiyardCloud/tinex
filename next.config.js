/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Dev badge overlaps the mobile bottom nav.
  devIndicators: false,
  // Transfer analytics moved under Analytics in the v2 navigation; old links keep working.
  async redirects() {
    return [{ source: '/transfer-analytics', destination: '/analytics/transfers', permanent: true }];
  },
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
  webpack: (config, { isServer, dev }) => {
    if (dev) {
      // Harness output (tmp/: screenshots, logs) and the separate prototype app are not part of
      // this app; watching them made the dev server recompile mid-screenshot (epic visual stage).
      const prev = config.watchOptions?.ignored;
      const extra = ['**/tmp/**', '**/prototype/**'];
      const ignored = Array.isArray(prev)
        ? [...prev, ...extra]
        : typeof prev === 'string'
          ? [prev, ...extra]
          : prev instanceof RegExp
            ? new RegExp(`${prev.source}|[\\/](tmp|prototype)[\\/]`)
            : extra;
      config.watchOptions = { ...config.watchOptions, ignored };
    }
    if (isServer) {
      // Don't bundle pdf-parse and its dependencies for server
      config.externals = config.externals || [];
      config.externals.push('pdf-parse', 'canvas');
    }
    return config;
  },
}

module.exports = nextConfig
