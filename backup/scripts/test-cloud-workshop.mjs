import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

function compile(path) {
  const output = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true,
  });
  assert.equal(output.diagnostics.length, 0);
  const exports = {};
  vm.runInNewContext(output.outputText, { exports, URLSearchParams });
  return exports;
}
const client = compile('src/features/cloudWorkshop/client.ts');
const routes = compile('src/utils/labRoutes.ts');
const sid = 'a'.repeat(32);
const scope = { assignment: 7, lab: 'aws-security-workshop', module: 'aws-iam' };
const session = () => ({ session_id: sid, assignment_id: 7, lab_id: scope.lab, module_id: scope.module,
  revision: 1, state: 'READY', mode: 'live-cloud', expires_at: '2030-01-01T00:00:00Z', resources: [], result: null });
const catalog = () => ({ schema_version: 1, lab_id: scope.lab, provider: 'aws', title: 'AWS workshop', duration_minutes: 165,
  modules: ['iam','data','incident'].map((suffix, index) => ({ id: `aws-${suffix}`, title: suffix, duration_minutes: index === 2 ? 45 : 60,
    mode: index === 2 ? 'recorded-evidence' : 'live-cloud', scenario: 'Scenario', objectives: ['Investigate'], tasks: [{ title: 'Task', instruction: 'Review' }] })) });

test('assignment routes retain ownership context and do not fall into the old generic cloud route', () => {
  assert.equal(routes.assignmentLabPath('aws-security-workshop', 7), '/labs/cloud-workshop/aws-security-workshop?assignment_id=7');
  assert.equal(routes.assignmentLabPath('gcp-security-workshop', 8), '/labs/cloud-workshop/gcp-security-workshop?assignment_id=8');
  assert.equal(routes.labPath('cloudcorp-aws-lab'), '/labs/cloud-security-lab/session/sess-cloud-01');
});
test('identifiers reject path injection and unsafe assignment values', () => {
  for (const value of ['0','-1','2.5','0x10','1?admin=true','9007199254740992']) assert.equal(client.assignmentId(value), null);
  for (const value of ['../another','A'.repeat(32),'a'.repeat(31)]) assert.equal(client.sessionId(value), false);
  assert.equal(client.sessionId(sid), true);
  assert.throws(() => client.workshopClient(() => {}, 0, scope.lab));
});
test('the catalog enforces provider, module identity, mode and the 165-minute budget', () => {
  assert.equal(client.catalogValid(catalog(), scope.lab), true);
  for (const change of [value => { value.duration_minutes = 1000; }, value => { value.modules[0].id = 'gcp-iam'; },
    value => { value.modules[2].mode = 'live-cloud'; }, value => { value.modules[1].duration_minutes = 120; }]) {
    const value = catalog(); change(value); assert.equal(client.catalogValid(value, scope.lab), false);
  }
});
test('session identity and actual check counts must agree before progress is displayed', () => {
  assert.equal(client.sessionValid(session(), scope), true);
  for (const field of ['assignment_id','lab_id','module_id','mode']) {
    assert.equal(client.sessionValid({ ...session(), [field]: 'different' }, scope), false);
  }
  const result = { passed: true, score: 1, maximum: 1, observed_at: '2026-11-12T00:00:00Z',
    checks: [{ id: 'one', title: 'Live check', passed: true, feedback: 'Verified' }], completion: { points_awarded: 100, already_completed: false } };
  assert.equal(client.sessionValid({ ...session(), state: 'PASSED', result }, scope), true);
  assert.equal(client.sessionValid({ ...session(), result: { ...result, score: 2 } }, scope), false);
  assert.equal(client.sessionValid({ ...session(), result: { ...result, checks: [{ ...result.checks[0], passed: false }] } }, scope), false);
  assert.equal(client.sessionValid({ ...session(), state: 'PASSED', result: null }, scope), false);
});
test('verification never submits a client score, resource identifier or claimed cloud result', async () => {
  const requests = [];
  const api = client.workshopClient(async (path, init) => {
    requests.push({ path, init });
    return { ok: true, status: 200, json: async () => ({ session_id: sid, ticket: 'x'.repeat(48) }) };
  }, 7, scope.lab);
  await api.start(scope.module); await api.verify(sid, 3); await api.stop(sid, 4); await api.ticket(sid);
  assert.deepEqual(JSON.parse(requests[1].init.body), { assignment_id: 7, lab_id: scope.lab, expected_revision: 3 });
  assert.ok(!/score|passed|credential|bucket|project_id/.test(JSON.stringify(requests)));
  assert.equal(client.terminalPath(sid, 7), `/api/v1/cloud-workshop/sessions/${sid}/terminal?assignment_id=7`);
  assert.throws(() => client.terminalPath('../escape', 7));
});
test('unavailable infrastructure never becomes an offline success', async () => {
  const api = client.workshopClient(async () => ({ ok: false, status: 503, json: async () => ({}) }), 7, scope.lab);
  await assert.rejects(api.start(scope.module), /runtime is not available/);
  const incompatible = client.workshopClient(async () => ({ ok: true, status: 200, json: async () => 'unexpected' }), 7, scope.lab);
  await assert.rejects(incompatible.catalog(), /incompatible response/);
});
