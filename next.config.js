/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Dev badge overlaps the mobile bottom nav.
  devIndicators: false,
  // Transfer analytics moved under Analytics in the v2 navigation; old links keep working.
  async redirects() {
    return [{ source: '/transfer-analytics', destination: '/analytics/transfers', permanent: true }];
  },
  // The OAuth consent screen and sign-in must never sit inside another site's frame (clickjacking, RFC 6819 §4.4.1.9).
  async headers() {
    const noFraming = [
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
    ];
    return [
      { source: '/connect', headers: noFraming },
      { source: '/auth', headers: noFraming },
    ];
  },
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
  webpack: (config, { isServer, dev }) => {
    if (dev) {
      // Harness output (tmp/: screenshots, logs) is not part of this app; watching it made the
      // dev server recompile mid-screenshot (epic visual stage).
      const prev = config.watchOptions?.ignored;
      const extra = ['**/tmp/**'];
      const ignored = Array.isArray(prev)
        ? [...prev, ...extra]
        : typeof prev === 'string'
          ? [prev, ...extra]
          : prev instanceof RegExp
            ? new RegExp(`${prev.source}|[\\/]tmp[\\/]`)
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
