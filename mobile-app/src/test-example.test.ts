/**
 * Simple example test to verify Jest is working
 */

import { describe, it, expect } from '@jest/globals';

describe('Example Test Suite', () => {
  it('should add two numbers', () => {
    const result = 2 + 2;
    expect(result).toBe(4);
  });

  it('should multiply two numbers', () => {
    const result = 3 * 4;
    expect(result).toBe(12);
  });
});
