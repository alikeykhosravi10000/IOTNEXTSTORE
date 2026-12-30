import { assertWebRateLimitConfig } from "./lib/client-ip";

try {
  assertWebRateLimitConfig();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  // Stop the server instead of serving with a broken configuration
  process.exit(1);
}
