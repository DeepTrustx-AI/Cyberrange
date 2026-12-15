import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function loadTsModule(relPath) {
  const raw = await readFile(new URL(`../${relPath}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(raw, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const page = await readFile(new URL('../src/pages/user/ChallengeSession.tsx', import.meta.url), 'utf8');

test('an assignment opens the OT labs inside that assignment', async () => {
  const { labPath, assignmentLabPath } = await loadTsModule('src/utils/labRoutes.ts');
  for (const lab of ['ot-railroad-north', 'ot-water-treatment', 'ot-security-lab']) {
    assert.equal(assignmentLabPath(lab, 42), `${labPath(lab)}?assignment_id=42`);
  }
  assert.equal(assignmentLabPath('command-line-lab', 42), labPath('command-line-lab'));
});

test('the lab page sends its assignment with every OT lab call', () => {
  for (const call of [
    "withAssignment('/api/v1/private-lab-content/' + encodeURIComponent(labId || 'lab1-recon'))",
    'withAssignment(`/api/v1/reporting/progress?lab_id=${labId}`)',
    'withAssignment(`${otLab.apiBase}/sessions/current`)',
    "withAssignment('/api/v1/private-lab-content/ot-water-treatment/learning')",
    'flag: submittedFlag, session: sessionState, ...assignmentField',
    'command, session: sessionState, ...assignmentField',
    'hint_index: hintIdx + 1, session: sessionState, ...(isReconLab ? {} : assignmentField)',
    "module: activeModule.id, session: sessionState, ...assignmentField",
    'JSON.stringify({ ...updates, ...assignmentField })',
  ]) {
    assert.ok(page.includes(call), call);
  }
});

test('Railnorth and OT Security keep their stage buttons', () => {
  assert.ok(page.includes("dark:border-slate-800 ${isOTWaterLab ? 'hidden' : ''}"));
  assert.ok(!page.includes("dark:border-slate-800 ${isManagedOTLab ? 'hidden' : ''}"));
});
