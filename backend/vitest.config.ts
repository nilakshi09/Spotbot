import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Dummy values so src/config/env.ts validates. Unit tests mock the DB and
    // never talk to real services; CI can override any of these.
    env: {
      NODE_ENV: 'test',
      FRONTEND_URL: 'http://localhost:3000',
      DATABASE_URL: 'postgresql://spotbot:spotbot_dev@localhost:5432/spotbot',
      REDIS_URL: 'redis://localhost:6379',
      JWT_SECRET: 'test-jwt-secret-key-at-least-32-chars-long',
      JWT_REFRESH_SECRET: 'test-refresh-secret-key-at-least-32-chars-long',
    },
  },
});
