import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  ALLOWED_TRANSITIONS,
  addDfeToAuthorized,
  addDriverToAuthorized,
  cancelMdfe,
  closeMdfe,
} from '../../src/modules/mdfe/mdfe-lifecycle.service.js';

describe('MDF-e lifecycle state machine & SEFAZ events (110111, 110112, 110114, 110115)', () => {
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

  it('should allow AUTHORIZED -> CLOSED and CANCELLED', () => {
    assert.ok(ALLOWED_TRANSITIONS.AUTHORIZED.includes('CLOSED'));
    assert.ok(ALLOWED_TRANSITIONS.AUTHORIZED.includes('CANCELLED'));
  });

  it('should not allow CLOSED/CANCELLED -> any or backwards transitions', () => {
    assert.deepStrictEqual(ALLOWED_TRANSITIONS.CLOSED, []);
    assert.deepStrictEqual(ALLOWED_TRANSITIONS.CANCELLED, []);
    assert.ok(!ALLOWED_TRANSITIONS.VALIDATED.includes('DRAFT'));
    assert.ok(!ALLOWED_TRANSITIONS.AUTHORIZED.includes('VALIDATED'));
  });

  it('closeMdfe (110112) should reject missing or mismatched IBGE 7-digit city code', async () => {
    await assert.rejects(
      () => closeMdfe('c1', 'd1', { closingState: 'SP', closingCityCode: '3304557' }),
      /não pertence à UF SP/i,
    );
  });

  it('cancelMdfe (110111) should reject justification shorter than 15 chars', async () => {
    await assert.rejects(
      () => cancelMdfe('c1', 'd1', { justification: 'curta' }),
      /mínimo 15 caracteres/i,
    );
  });

  it('should export addDriverToAuthorized (110114) and addDfeToAuthorized (110115)', () => {
    assert.strictEqual(typeof addDriverToAuthorized, 'function');
    assert.strictEqual(typeof addDfeToAuthorized, 'function');
  });
});
