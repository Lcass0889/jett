import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // permite um segundo servidor de desenvolvimento no mesmo diretório sem compartilhar a pasta de build
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-better-sqlite3", "better-sqlite3", "bcryptjs"],
  async headers() {
    const base = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "same-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
    ];
    return [
      // o sistema interno nunca pode ser exibido dentro de outro site
      { source: "/((?!chat/).*)", headers: [...base, { key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] },
      // o chat público pode ser incorporado no site da loja (iframe)
      { source: "/chat/:path*", headers: [...base, { key: "Content-Security-Policy", value: "frame-ancestors *" }] },
    ];
  },
};

export default nextConfig;
