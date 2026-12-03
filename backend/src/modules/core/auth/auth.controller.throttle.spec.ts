import { AuthController } from './auth.controller';

// Streng genug fuer den In-Memory-Fallback (limit <= 5, ttl <= 60 s) in FailOpenThrottlerStorage
describe('AuthController – Throttle', () => {
  it.each(['register', 'login'] as const)(
    '%s hat ein striktes eigenes Limit',
    (name) => {
      const handler = AuthController.prototype[name];
      expect(
        Reflect.getMetadata('THROTTLER:LIMITdefault', handler),
      ).toBeLessThanOrEqual(5);
      expect(
        Reflect.getMetadata('THROTTLER:TTLdefault', handler),
      ).toBeLessThanOrEqual(60000);
    },
  );
});
