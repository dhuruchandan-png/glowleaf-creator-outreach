import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite is only a local/test fallback; production uses Neon via DATABASE_URL.
  serverExternalPackages: ["@electric-sql/pglite", "xlsx"],
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET,POST,OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "*" },
        ],
      },
    ];
  },
};
export default config;
