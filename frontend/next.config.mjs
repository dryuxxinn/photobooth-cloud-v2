/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  async rewrites() {
    // Only proxy legacy routes when explicitly running in Docker legacy mode
    if (process.env.NEXT_PUBLIC_RUNTIME_MODE === "legacy") {
      const backendHost =
        process.env.INTERNAL_BACKEND_URL || "http://backend:8000";
      return [
        { source: "/session/:path*", destination: `${backendHost}/session/:path*` },
        { source: "/payment/:path*", destination: `${backendHost}/payment/:path*` },
        { source: "/camera/:path*", destination: `${backendHost}/camera/:path*` },
        { source: "/printer/:path*", destination: `${backendHost}/printer/:path*` },
        { source: "/image/:path*", destination: `${backendHost}/image/:path*` },
        { source: "/health", destination: `${backendHost}/health` },
        { source: "/templates", destination: `${backendHost}/templates` },
        { source: "/storage/:path*", destination: `${backendHost}/storage/:path*` },
      ];
    }

    // Serverless Vercel mode: alias legacy DOKU webhook URLs directly to /api/payment/doku/notify
    return [
      {
        source: "/payment/doku/notify",
        destination: "/api/payment/doku/notify",
      },
      {
        source: "/api/v1/payment/doku/notify",
        destination: "/api/payment/doku/notify",
      },
      {
        source: "/v1.0/qr/qr-mpm-notify",
        destination: "/api/payment/doku/notify",
      },
    ];
  },
};

export default nextConfig;
