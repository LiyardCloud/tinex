import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `next build` / `next start` use their own folder, so a build during `npm run dev`
  // does not overwrite the dev server's chunks (blank unstyled page, 404 on JS/CSS).
  distDir: process.env.NODE_ENV === "production" ? ".next-build" : ".next",
  // Dev badge overlaps the mobile bottom nav.
  devIndicators: false,
};

export default nextConfig;
