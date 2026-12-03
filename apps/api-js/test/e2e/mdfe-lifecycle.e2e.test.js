import { describe, it } from 'node:test';
import assert from 'node:assert';

// Este teste E2E requer servidor Express rodando e banco PostgreSQL local.
// Marca como NÃO COMPROVADO até que o ambiente local esteja disponível.
describe('MDF-e lifecycle E2E', () => {
  it('should expose transitionStatus function', async () => {
    const { transitionStatus } = await import('../../src/modules/mdfe/mdfe-lifecycle.service.js');
    assert.ok(typeof transitionStatus === 'function');
  });
});
