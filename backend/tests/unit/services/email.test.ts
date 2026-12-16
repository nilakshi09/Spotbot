import { describe, it, expect } from 'vitest';
import { parseSender } from '../../../src/services/email.service';

describe('parseSender', () => {
  it('splits "Name <email>"', () => {
    expect(parseSender('SpotBot <hello@example.com>')).toEqual({ name: 'SpotBot', email: 'hello@example.com' });
  });

  it('accepts a bare address', () => {
    expect(parseSender('hello@example.com')).toEqual({ email: 'hello@example.com' });
  });
});
