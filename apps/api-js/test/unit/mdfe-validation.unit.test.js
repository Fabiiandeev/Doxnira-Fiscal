import { describe, it } from 'node:test';
import assert from 'node:assert';
import { runPreflightValidation } from '../../src/modules/mdfe/mdfe-validation.service.js';
import {
  areStatesAdjacent,
  checkAndAutoCloseOpenMdfe,
  computeMod11Dv,
  healMdfeCstatRejection,
  validateMdfeAccessKey,
  validateMdfeInfDoc,
  validateMdfePayload,
  validateMdfeRodo,
  validateMdfeRouteStates,
  validateMdfeTotals,
} from '../../src/services/mdfe-validation.service.js';

function makeValidKey(model = '55', tpEmis = '1', seq = '000000001') {
  const base43 = `35260412345678000195${model}001${seq}${tpEmis}12345678`;
  return base43 + computeMod11Dv(base43);
}

describe('MDF-e pre-flight & layout 3.00a+ validation', () => {
  it('should export runPreflightValidation', () => {
    assert.ok(typeof runPreflightValidation === 'function');
  });

  it('should require infPercurso when UFIni and UFFim are not adjacent (cStat 662)', () => {
    assert.strictEqual(areStatesAdjacent('SP', 'RJ'), true);
    assert.strictEqual(areStatesAdjacent('SP', 'BA'), false);

    const fail = validateMdfeRouteStates([], 'SP', 'BA');
    assert.strictEqual(fail.valid, false);
    assert.ok(fail.errors.some((e) => e.code === 'MDFE_PERCURSO_REQUIRED_CSTAT_662'));

    const ok = validateMdfeRouteStates(['MG'], 'SP', 'BA');
    assert.strictEqual(ok.valid, true);
  });

  it('should validate IBGE 7-digit prefix against UFIni/UFFim (cStat 612)', () => {
    const mismatch = validateMdfeRouteStates([], 'SP', 'RJ', {
      loadingCityCode: '3304557', // RJ em UFIni=SP
      unloadingCityCode: '3304557',
    });
    assert.strictEqual(mismatch.valid, false);
    assert.ok(mismatch.errors.some((e) => e.code === 'MDFE_IBGE_UF_MISMATCH_CSTAT_612'));
  });

  it('should validate MDF-e access key (Mod. 58, tpEmis 1/2, Mod 11)', () => {
    const valid58 = makeValidKey('58', '1');
    assert.strictEqual(validateMdfeAccessKey(valid58).valid, true);
    const badTpEmis = makeValidKey('58', '9');
    assert.strictEqual(validateMdfeAccessKey(badTpEmis).valid, false);
  });

  it('should block duplicate keys in infDoc (cStat 665) and validate totals (cStat 686)', () => {
    const nfeKey = makeValidKey('55', '1', '000000001');
    const cteKey = makeValidKey('57', '1', '000000002');

    const dup = validateMdfeInfDoc([{ accessKey: nfeKey }, { accessKey: nfeKey }]);
    assert.strictEqual(dup.valid, false);
    assert.ok(dup.errors.some((e) => e.code === 'MDFE_INFDOC_DUPLICATE_CSTAT_665'));

    const totBad = validateMdfeTotals(
      { qNFe: 2, qCTe: 1, vCarga: 0, qCarga: 100, cUnid: '01' },
      [{ accessKey: nfeKey }, { accessKey: cteKey }],
    );
    assert.strictEqual(totBad.valid, false);
    assert.ok(totBad.errors.some((e) => e.code === 'MDFE_TOT_QNFE_MISMATCH_CSTAT_686'));
    assert.ok(totBad.errors.some((e) => e.code === 'MDFE_TOT_VCARGA_INVALID_CSTAT_686'));
  });

  it('should validate modal rodoviario (RNTRC 8 digits, plate, max 3 trailers)', () => {
    const badRodo = validateMdfeRodo({
      RNTRC: '123',
      vehicles: [
        { vehicleRole: 'TRACAO', plate: 'INVALID' },
        { vehicleRole: 'REBOQUE', plate: 'ABC1D23' },
        { vehicleRole: 'REBOQUE', plate: 'ABC1D24' },
        { vehicleRole: 'REBOQUE', plate: 'ABC1D25' },
        { vehicleRole: 'REBOQUE', plate: 'ABC1D26' },
      ],
    });
    assert.strictEqual(badRodo.valid, false);
    assert.ok(badRodo.errors.some((e) => e.code === 'MDFE_RODO_RNTRC_INVALID'));
    assert.ok(badRodo.errors.some((e) => e.code === 'MDFE_RODO_MAX_TRAILERS'));
    assert.ok(badRodo.errors.some((e) => e.code === 'MDFE_VEHICLE_PLATE_INVALID'));
  });

  it('should auto-close open MDF-e for same plate and unloadingState (anti-cStat 663)', async () => {
    const drafts = [
      { id: 'old-1', companyId: 'c1', status: 'AUTHORIZED', unloadingState: 'RJ', vehicles: [{ plate: 'ABC1D23' }] },
      { id: 'cur-2', companyId: 'c1', status: 'DRAFT', unloadingState: 'RJ', vehicles: [{ plate: 'ABC1D23' }] },
    ];
    const res = await checkAndAutoCloseOpenMdfe({
      companyId: 'c1',
      plate: 'ABC-1D23',
      unloadingState: 'RJ',
      currentDraftId: 'cur-2',
      existingDrafts: drafts,
    });
    assert.strictEqual(res.conflictDetected, true);
    assert.strictEqual(res.autoClosedCount, 1);
    assert.deepStrictEqual(res.closedDraftIds, ['old-1']);
    assert.strictEqual(res.cStatPrevented, '663');
    assert.strictEqual(drafts[0].status, 'CLOSED');
  });

  it('should provide deterministic self-healing handlers for MDF-e cStat codes', () => {
    for (const code of ['225', '539', '612', '662', '663', '665', '686']) {
      const healed = healMdfeCstatRejection({ cMDF: '00000001' }, code, `Rejeicao ${code}`);
      assert.strictEqual(healed.healed, true);
      assert.ok(healed.actions.length > 0);
    }
    const xsdBad = validateMdfePayload({ xsdTags: ['tot', 'ide'] });
    assert.strictEqual(xsdBad.valid, false);
  });
});
