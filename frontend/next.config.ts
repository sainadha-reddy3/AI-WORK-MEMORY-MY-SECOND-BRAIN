import type { NextConfig } from "next";

// Where the backend is.
// - In the Codespace (npm run dev): localhost:8000, the default.
// - In the Kubernetes lab: set BACKEND_URL when building the image,
//   e.g. http://awm-backend:8000 — the backend's Service name.
const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8000";

const nextConfig: NextConfig = {
  // Produce a self-contained server with only the files it needs,
  // for small production images. Doesn't affect `npm run dev`.
  output: "standalone",
  experimental: {
    // Voice transcription on a small CPU can take longer than the
    // default 30 seconds; don't let the proxy give up first.
    proxyTimeout: 180_000,
  },
  async rewrites() {
    return [
      {
        // Anything the browser requests at /api/* is forwarded by
        // Next.js (server-side) to the backend, so CORS never applies.
        source: "/api/:path*",
        destination: `${BACKEND_URL}/:path*`,
      },
    ];
  },
};

export default nextConfig;