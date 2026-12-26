import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount } from './tokenAmount.ts';

test('a comma is a decimal separator, never cut off', () => {
  assert.equal(parseAmount('1,5', 6), 1_500_000);
  assert.equal(parseAmount('0,5', 6), 500_000);
  assert.equal(parseAmount('1.5', 6), 1_500_000);
  assert.equal(parseAmount(' 50 ', 6), 50_000_000);
  assert.equal(parseAmount('.5', 6), 500_000);
  assert.equal(parseAmount('5,', 6), 5_000_000);
});

test('no rounding, and nothing smaller than the asset allows', () => {
  assert.equal(parseAmount('0.000001', 6), 1);
  assert.equal(parseAmount('1.1', 6), 1_100_000);
  assert.equal(parseAmount('1.1000000', 6), 1_100_000);
  assert.equal(parseAmount('0.0000001', 6), null);
  assert.equal(parseAmount('3', 0), 3);
  assert.equal(parseAmount('3.0', 0), 3);
  assert.equal(parseAmount('3.5', 0), null);
});

test('without a known precision nothing is parsed', () => {
  assert.equal(parseAmount('5.5', undefined as unknown as number), null);
  assert.equal(parseAmount('5', NaN), null);
});

test('anything unclear is refused', () => {
  for (const x of ['', '.', ',', '0', '0,0', '-1', '1e3', '1.000,5', '1,000.5', '1 000', 'abc', '99999999999999999999', '0.' + '0'.repeat(200_000) + '1', '٥']) {
    assert.equal(parseAmount(x, 6), null, x);
  }
});
