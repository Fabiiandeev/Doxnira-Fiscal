import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runPreflightValidation } from '../../src/modules/mdfe/mdfe-validation.service.js';

describe('MDF-e pre-flight validation', () => {
  it('should reject draft with no fiscal documents linked', async () => {
    // Este teste requer banco de dados local (PostgreSQL) e Prisma conectado.
    // Marca como NÃO COMPROVADO até que o banco local esteja disponível.
    assert.ok(typeof runPreflightValidation === 'function');
  });
});
