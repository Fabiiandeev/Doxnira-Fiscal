import { describe, it } from 'node:test';
import assert from 'node:assert';
import { ALLOWED_TRANSITIONS } from '../../src/modules/mdfe/mdfe-lifecycle.service.js';

describe('MDF-e lifecycle state machine', () => {
  it('should allow DRAFT -> PENDING_VALIDATION', () => {
    assert.ok(ALLOWED_TRANSITIONS.DRAFT.includes('PENDING_VALIDATION'));
  });

  it('should allow PENDING_VALIDATION -> VALIDATED', () => {
    assert.ok(ALLOWED_TRANSITIONS.PENDING_VALIDATION.includes('VALIDATED'));
  });

  it('should allow VALIDATED -> READY_TO_TRANSMIT', () => {
    assert.ok(ALLOWED_TRANSITIONS.VALIDATED.includes('READY_TO_TRANSMIT'));
  });

  it('should allow READY_TO_TRANSMIT -> AUTHORIZED', () => {
    assert.ok(ALLOWED_TRANSITIONS.READY_TO_TRANSMIT.includes('AUTHORIZED'));
  });

  it('should allow AUTHORIZED -> CLOSED', () => {
    assert.ok(ALLOWED_TRANSITIONS.AUTHORIZED.includes('CLOSED'));
  });

  it('should allow AUTHORIZED -> CANCELLED', () => {
    assert.ok(ALLOWED_TRANSITIONS.AUTHORIZED.includes('CANCELLED'));
  });

  it('should not allow CLOSED -> any', () => {
    assert.deepStrictEqual(ALLOWED_TRANSITIONS.CLOSED, []);
  });

  it('should not allow CANCELLED -> any', () => {
    assert.deepStrictEqual(ALLOWED_TRANSITIONS.CANCELLED, []);
  });

  it('should not allow backwards transitions', () => {
    assert.ok(!ALLOWED_TRANSITIONS.VALIDATED.includes('DRAFT'));
    assert.ok(!ALLOWED_TRANSITIONS.AUTHORIZED.includes('VALIDATED'));
  });
});
