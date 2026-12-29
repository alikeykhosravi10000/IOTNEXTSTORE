// Dummy values for tests only. They override .env, so tests never reach
// a real database or SMS account. These are not secrets.
export const testEnv = {
  NODE_ENV: 'test',
  WEB_ORIGIN: 'http://localhost:3000',
  DATABASE_URL:
    'sqlserver://127.0.0.1:1;database=test;user=test;password=test',
  JWT_ACCESS_SECRET: 'test-only-jwt-access-secret-not-for-production',
  OTP_HASH_SECRET: 'test-only-otp-hash-secret-not-for-production',
  SMS_IR_API_KEY: 'test-only-sms-api-key',
};
