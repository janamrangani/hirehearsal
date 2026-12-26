import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "") } },
  test: {
    include: ["tests/**/*.test.ts"],
    // Starting a database takes a moment on a slow computer.
    hookTimeout: 60_000,
    testTimeout: 20_000,
    // Pretend values. No test talks to a real service.
    env: {
      SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
      STRIPE_SECRET_KEY: "sk_test_pretend",
      STRIPE_WEBHOOK_SECRET: "whsec_pretend",
    },
  },
});
