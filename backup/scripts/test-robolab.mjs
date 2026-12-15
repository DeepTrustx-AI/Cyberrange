import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function loadTsModule(relPath, replacer = (s) => s) {
  const raw = await readFile(new URL(`../${relPath}`, import.meta.url), 'utf8');
  const source = replacer(raw);
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

async function loadRobolabApiModules() {
  const libApiSrc = (await readFile(new URL('../src/lib/api.ts', import.meta.url), 'utf8'))
    .replaceAll('import.meta.env.VITE_API_URL', "''");
  const typesSrc = await readFile(new URL('../src/components/robolab/types.ts', import.meta.url), 'utf8');
  const apiSrc = await readFile(new URL('../src/components/robolab/api.ts', import.meta.url), 'utf8');

  const toUrl = (src) => {
    const js = ts.transpileModule(src, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText;
    return `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
  };

  const libApiUrl = toUrl(libApiSrc);
  const typesUrl = toUrl(typesSrc);
  const apiUrl = toUrl(
    apiSrc
      .replaceAll("'../../lib/api'", `'${libApiUrl}'`)
      .replaceAll("'./types'", `'${typesUrl}'`),
  );

  const [typesMod, apiMod] = await Promise.all([import(typesUrl), import(apiUrl)]);
  return { ...typesMod, ...apiMod };
}

test('Platform touchpoints register robolab-lime routes, skills radar tracks, catalog copy, art, and Decision 6', async () => {
  const { labPath, assignmentLabPath } = await loadTsModule('src/utils/labRoutes.ts');
  assert.equal(labPath('robolab-lime'), '/labs/robolab-lime');
  assert.equal(assignmentLabPath('robolab-lime', 99), '/labs/robolab-lime?assignment_id=99');

  const { labSummary, moduleMinutes, labHours } = await loadTsModule('src/utils/labCopy.ts');
  assert.match(labSummary('robolab-lime', ''), /Kavach-3/i);
  for (const code of ['s1', 's2', 's3', 's4', 's5', 'a1', 'a2', 'a3', 'a4', 'a5']) {
    assert.ok(moduleMinutes('robolab-lime', `robolab-lime_${code}`, 0) > 0);
  }
  assert.ok(labHours('robolab-lime', 0) >= 6);

  const { LAB_SKILLS } = await loadTsModule('src/data/skills.ts');
  const roboSkills = LAB_SKILLS['robolab-lime'];
  assert.ok(roboSkills);
  assert.equal(roboSkills.skills.length, 5);
  assert.ok(roboSkills.skills.length >= 3 && roboSkills.skills.length <= 8);

  const { categoryMeta } = await loadTsModule('src/utils/labMeta.ts', (src) =>
    src.replace(
      /import\s*\{[\s\S]*?\}\s*from\s*'lucide-react';/,
      "const Bot = {}; const ClipboardCheck = {}; const Cloud = {}; const FlaskConical = {}; const KeyRound = {}; const Puzzle = {}; const Radar = {}; const ShieldHalf = {}; const TerminalSquare = {}; const Workflow = {}; type LucideIcon = Record<string, never>;",
    ),
  );
  assert.equal(categoryMeta('Robotics & Autonomous Systems').label, 'Robotics');
  assert.equal(categoryMeta('robotics').label, 'Robotics');
  assert.equal(categoryMeta('OT / ICS Security').label, 'OT / ICS');

  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.ok(appSrc.includes('path="/labs/robolab-lime/:moduleId?"'));
  assert.ok(appSrc.includes('<RoboticsLabPage />'));

  const availSrc = await readFile(new URL('../src/pages/user/AvailableLabs.tsx', import.meta.url), 'utf8');
  assert.ok(availSrc.includes("id === 'robolab-lime') openRoboticsLab('/labs/robolab-lime')"));
  assert.ok(availSrc.includes('<RoboticsBrowserNoticeDialog'));
  assert.ok(availSrc.includes("value: 'robotics'"));

  const purchasedSrc = await readFile(new URL('../src/pages/admin/PurchasedLabsPage.tsx', import.meta.url), 'utf8');
  assert.ok(purchasedSrc.includes("labId === 'robolab-lime'"));
  assert.ok(purchasedSrc.includes('<RoboticsBrowserNoticeDialog'));

  const marketSrc = await readFile(new URL('../src/pages/admin/LabMarketplace.tsx', import.meta.url), 'utf8');
  assert.ok(marketSrc.includes('<option value="Robotics">Robotics</option>'));

  const designMd = await readFile(new URL('../DESIGN.md', import.meta.url), 'utf8');
  assert.ok(designMd.includes('RoboticsLabPage'));
  assert.ok(designMd.includes('Decision 6'));

  const oxlintCfg = JSON.parse(await readFile(new URL('../.oxlintrc.json', import.meta.url), 'utf8'));
  assert.ok(Array.isArray(oxlintCfg.ignorePatterns));
  assert.ok(oxlintCfg.ignorePatterns.includes('public/robolab-viewer/**'));

  const { labArtKind } = await loadTsModule('src/utils/labArtKind.ts');
  assert.equal(labArtKind('robolab-lime', 'Robotics & Autonomous Systems'), 'robotics');

  for (const rel of [
    '../src/assets/lab-art/robotics-light.webp',
    '../src/assets/lab-art/robotics-dark.webp',
    '../src/assets/lab-clips/robotics-light.webp',
    '../src/assets/lab-clips/robotics-dark.webp',
    '../public/robolab-viewer/index.html',
    '../public/robolab-viewer/layouts/base.json',
    '../public/robolab-viewer/layouts/camera.json',
    '../public/robolab-viewer/layouts/nav.json',
    '../public/robolab-viewer/layouts/explore.json',
    '../public/robolab-viewer/layouts/room.json',
    '../public/robolab-viewer/layouts/detection.json',
    '../public/robolab-viewer/layouts/manip.json',
  ]) {
    await access(new URL(rel, import.meta.url));
  }
});

test('Robolab core files satisfy zero-comment, LF-only, zero-em-dash, no-violet, and security hygiene', async () => {
  const coreFiles = [
    'src/pages/user/RoboticsLabPage.tsx',
    'src/components/robolab/types.ts',
    'src/components/robolab/api.ts',
    'src/components/robolab/browserCompat.ts',
    'src/components/robolab/RoboticsBrowserNoticeDialog.tsx',
    'src/components/robolab/FlipGrid.tsx',
    'src/components/robolab/LichtblickStage.tsx',
    'src/components/robolab/LichtblickGuide.tsx',
    'src/components/robolab/content/lichtblickGuide.ts',
    'src/components/robolab/RoboticsTerminalPane.tsx',
    'src/components/robolab/RoboticsCodeEditor.tsx',
  ];

  for (const rel of coreFiles) {
    const src = await readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
    assert.ok(!src.includes('\r\n'), `${rel} must use LF line endings`);
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${rel} must not contain em or en dashes`);
    assert.doesNotMatch(src, /(?:^|[\s;({])\/\/|\/\*/m, `${rel} must not contain code comments`);
    assert.doesNotMatch(src, /innerHTML|dangerouslySetInnerHTML|\beval\s*\(|new Function\s*\(/, `${rel} must avoid DOM XSS sinks`);
    assert.doesNotMatch(src, /\bfetch\s*\(|VITE_API_URL/, `${rel} must route through src/lib/api.ts`);
    assert.doesNotMatch(src, /transition-all|transition:\s*all\b/, `${rel} must not use transition-all`);
    assert.doesNotMatch(src, /\b(?:purple|violet|indigo)-\d{2,3}\b/, `${rel} must honor the No Violet rule`);
  }

  const stageSrc = await readFile(new URL('../src/components/robolab/LichtblickStage.tsx', import.meta.url), 'utf8');
  assert.ok(stageSrc.includes('sandbox="allow-scripts allow-same-origin"'));
  assert.doesNotMatch(stageSrc, /allow-top-navigation|allow-popups|allow-forms/);
  assert.doesNotMatch(stageSrc, /\?token=/);
  assert.ok(stageSrc.includes("label: 'Base 3D'"));
  assert.ok(stageSrc.includes("label: 'Nav Map'"));
  assert.ok(stageSrc.includes("label: 'Arm & Grip'"));
  assert.ok(stageSrc.includes('Drag: Orbit'));
  assert.ok(stageSrc.includes('3D Guide'));
  assert.ok(stageSrc.includes('<LichtblickIntroPrompt'));
  assert.ok(stageSrc.includes('<LichtblickGuide'));

  const lbGuideSrc = await readFile(new URL('../src/components/robolab/LichtblickGuide.tsx', import.meta.url), 'utf8');
  assert.ok(lbGuideSrc.includes('popover="manual"'));
  assert.ok(lbGuideSrc.includes('New to this 3D viewer?'));
  assert.ok(lbGuideSrc.includes('Yes, show me around'));
  assert.ok(lbGuideSrc.includes('restoreLichtblickDefaults'));

  const { LICHTBLICK_GUIDE_STEPS } = await loadTsModule('src/components/robolab/content/lichtblickGuide.ts');
  assert.equal(LICHTBLICK_GUIDE_STEPS.length, 7);

  const dialogSrc = await readFile(new URL('../src/components/robolab/RoboticsBrowserNoticeDialog.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(dialogSrc, /role="dialog"|aria-modal/);
  assert.ok(dialogSrc.includes("dialog.setAttribute('closedby', 'any')"));
  assert.ok(dialogSrc.includes("dialog.returnValue = ''"));
  assert.ok(dialogSrc.includes('Google Chrome'));
  assert.ok(dialogSrc.includes('Microsoft Edge'));
  assert.ok(dialogSrc.includes('+ Other Chromium-based browsers'));
  assert.ok(dialogSrc.includes('ChromiumBrandIcon'));

  const pageSrc = await readFile(new URL('../src/pages/user/RoboticsLabPage.tsx', import.meta.url), 'utf8');
  assert.ok(pageSrc.includes('popover="auto"'));
  assert.doesNotMatch(pageSrc, /role="menu"|aria-haspopup|role="dialog"|aria-modal/);
  assert.ok(pageSrc.includes("window.addEventListener('blur'"));
  assert.ok(pageSrc.includes("window.addEventListener('keydown'"));
  assert.ok(pageSrc.includes('data-tour="layout-control"'));
  assert.ok(pageSrc.includes('robolab-layout-popover'));
  assert.ok(pageSrc.includes('Switch to Soft Daylight'));
  assert.ok(pageSrc.includes('dialog.returnValue = \'\''));
  assert.ok(pageSrc.includes('el.inert = workspaceInert || coldOpenVisible'));
  assert.ok(pageSrc.includes('if (coldOpenVisible || tourOpen || glossaryOpen || confirmKind !== null)'));
  assert.ok(pageSrc.includes('compareResultsNewestFirst'));
  assert.ok(pageSrc.includes('handleSwitchLabSeat'));
  assert.ok(pageSrc.includes('gradingActiveRef'));
  assert.ok(pageSrc.includes('syncingResultsRef'));
  assert.ok(pageSrc.includes('sessionMutatingRef'));
  assert.ok(pageSrc.includes('if (sessionMutatingRef.current > 0) return null;'));
  assert.ok(pageSrc.includes('if (seq !== sessionSeqRef.current || sessionMutatingRef.current > 0) return null;'));
  assert.ok((pageSrc.match(/sessionMutatingRef\.current \+= 1;/g) ?? []).length >= 5);
  assert.ok(pageSrc.includes('cancelFlip={handleTourCancelFlip}'));
  assert.ok(pageSrc.includes('onPreviewSwap={handleTourPreviewSwap}'));
  assert.ok(pageSrc.includes('onRestorePreviewSwap={handleTourRestorePreviewSwap}'));
  assert.ok(pageSrc.includes('onLayoutSettled={handleLayoutSettled}'));

  const flipSrc = await readFile(new URL('../src/components/robolab/FlipGrid.tsx', import.meta.url), 'utf8');
  assert.ok(!flipSrc.includes('effectivePreset'));
  assert.ok(flipSrc.includes("layoutPreset === 'three-col'"));

  const termSrc = await readFile(new URL('../src/components/robolab/RoboticsTerminalPane.tsx', import.meta.url), 'utf8');
  assert.ok(termSrc.includes("termRef.current?.buffer.active.type !== 'normal'"));
  assert.ok(termSrc.includes('outcomeFlushTimerRef'));
  assert.ok(termSrc.includes('ROS 2 Jazzy Shell'));

  const editorSrc = await readFile(new URL('../src/components/robolab/RoboticsCodeEditor.tsx', import.meta.url), 'utf8');
  assert.ok(editorSrc.includes('dirtyRef.current'));
  assert.ok(editorSrc.includes('loadedSeatKeyRef'));
  assert.ok(editorSrc.includes('Ctrl+S'));

  const missionSrc = await readFile(new URL('../src/components/robolab/MissionPanel.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(missionSrc, /\bborder-l-/);

  const tourSrc = await readFile(new URL('../src/components/robolab/RoboticsTour.tsx', import.meta.url), 'utf8');
  assert.ok(tourSrc.includes('robolab-tour-mascot-badge'));
  assert.ok(pageSrc.includes('showDownloadControl'));
});

test('Browser compatibility detection recognizes Chrome, Edge, Firefox, Safari, and resets notice per browser family', async () => {
  const compat = await loadTsModule('src/components/robolab/browserCompat.ts');

  const chrome = compat.detectRobolabBrowser(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.8103.79 Safari/537.36',
    null,
  );
  assert.equal(chrome.family, 'chrome');
  assert.equal(chrome.supported, true);
  assert.equal(chrome.version, 157);

  const edge = compat.detectRobolabBrowser(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.4370.45',
    null,
  );
  assert.equal(edge.family, 'edge');
  assert.equal(edge.supported, true);
  assert.equal(edge.version, 158);

  const firefox = compat.detectRobolabBrowser(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:157.0) Gecko/20100101 Firefox/157.0',
    null,
  );
  assert.equal(firefox.family, 'firefox');
  assert.equal(firefox.supported, false);

  const safari = compat.detectRobolabBrowser(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
    null,
  );
  assert.equal(safari.family, 'safari');
  assert.equal(safari.supported, false);

  const oldChrome = compat.detectRobolabBrowser(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
    null,
  );
  assert.equal(oldChrome.family, 'chrome');
  assert.equal(oldChrome.supported, false);

  const opera = compat.detectRobolabBrowser(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36 OPR/119.0.0.0',
    null,
  );
  assert.equal(opera.family, 'chromium');
  assert.equal(opera.supported, true);
  assert.equal(opera.version, 134);

  const brave = compat.detectRobolabBrowser(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/135.0.0.0 Safari/537.36',
    [
      { brand: 'Chromium', version: '135' },
      { brand: 'Brave', version: '135' },
    ],
  );
  assert.equal(brave.family, 'chromium');
  assert.equal(brave.supported, true);
  assert.equal(brave.version, 135);

  const mem = new Map();
  const store = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
  };
  assert.equal(compat.hasAckedRobolabBrowserNotice('chrome', store), false);
  compat.ackRobolabBrowserNotice('chrome', store);
  assert.equal(compat.hasAckedRobolabBrowserNotice('chrome', store), true);
  assert.equal(compat.hasAckedRobolabBrowserNotice('firefox', store), false);
});

test('Robolab types and API client enforce allowlists, ws-tickets, and result normalization', async (t) => {
  const prevWindow = globalThis.window;
  globalThis.window = { location: { origin: 'https://academy.deeptrustxai.com' } };
  t.after(() => { globalThis.window = prevWindow; });

  const mod = await loadRobolabApiModules();

  for (const layout of ['base.json', 'camera.json', 'nav.json', 'explore.json', 'room.json', 'detection.json', 'manip.json']) {
    assert.equal(mod.isAllowedLichtblickLayout(layout), true);
  }
  assert.equal(mod.isAllowedLichtblickLayout('https://evil.example/a.json'), false);
  assert.equal(mod.resolveLabLayout('nav.json', 's5'), 'explore.json');
  for (const lab of ['a3', 'a4', 'a5']) {
    assert.equal(mod.resolveLabLayout('nav.json', lab), 'room.json');
    assert.equal(mod.resolveLabLayout('manip.json', lab), 'manip.json');
  }
  for (const lab of ['s1', 's2', 's3', 's4', 'a1', 'a2']) {
    assert.equal(mod.resolveLabLayout('nav.json', lab), 'nav.json');
  }
  assert.equal(mod.isAllowedLichtblickLayout('../base.json'), false);

  assert.equal(mod.isAllowedRobolabWorkspaceFile('a3', 'labs/a3/pick_place.py'), true);
  assert.equal(mod.isAllowedRobolabWorkspaceFile('a3', '~/labs/a3/pick_place.py'), true);
  assert.equal(mod.isAllowedRobolabWorkspaceFile('a3', 'labs/a5/tidy_room.py'), false);
  assert.equal(mod.isAllowedRobolabWorkspaceFile('a3', '../.bashrc'), false);
  assert.equal(mod.isAllowedRobolabWorkspaceFile('s1', 'labs/s1/drop_cube.sdf;id'), false);

  const api = mod.createRobolabApi(async (path) => {
    if (path.includes('/ws-ticket')) {
      return new Response(JSON.stringify({ ticket: 'tkt-short-1', expires_in: 30 }), { status: 200 });
    }
    if (path.includes('/results')) {
      return new Response(
        JSON.stringify({
          results: [
            {
              result_id: 'abc12345',
              lab: 's4',
              attempt: 2,
              passed: true,
              score: 100,
              max_score: 100,
              recorded_at: '2026-11-27T09:00:00Z',
              checks: [{ name: 'lidar', ok: true, detail: 'walls within 0.02 m' }],
              limits: [{ check: 'lidar', metric: 'err', value: 0.02, limit: 0.06, op: '<=', unit: 'm' }],
            },
          ],
          passed_modules: ['robolab-lime_s4'],
        }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ status: 'FROZEN', frozen_by: 'student' }), { status: 200 });
  });

  const ticket = await api.mintWsTicket('foxglove', 12);
  assert.equal(ticket.ticket, 'tkt-short-1');
  const fgUrl = api.foxgloveWebSocketUrl(ticket.ticket, 12);
  assert.equal(
    fgUrl,
    'wss://academy.deeptrustxai.com/api/v1/robolab/proxy/ws/foxglove?ticket=tkt-short-1&assignment_id=12',
  );
  assert.ok(!fgUrl.includes('token='));

  const terminalPath = '/api/v1/robolab/proxy/ws/terminal?ticket=tkt-short-1&assignment_id=12';
  const defaultTerminalUrl = 'wss://academy.deeptrustxai.com' + terminalPath;
  assert.equal(mod.robolabWebSocketUrl(terminalPath), defaultTerminalUrl);
  assert.equal(
    mod.robolabWebSocketUrl(terminalPath, 'wss://robotics-direct.deeptrustxai.com'),
    'wss://robotics-direct.deeptrustxai.com' + terminalPath,
  );
  assert.equal(
    mod.robolabWebSocketUrl(terminalPath, 'wss://robotics-direct.deeptrustxai.com:8443'),
    'wss://robotics-direct.deeptrustxai.com:8443' + terminalPath,
  );
  for (const invalidOrigin of [
    'https://robotics-direct.deeptrustxai.com',
    'ws://robotics-direct.deeptrustxai.com',
    'wss://user:pass@robotics-direct.deeptrustxai.com',
    'wss://robotics-direct.deeptrustxai.com/extra-path',
    'wss://robotics-direct.deeptrustxai.com/?token=evil',
    'javascript:alert(1)',
  ]) {
    assert.equal(mod.robolabWebSocketUrl(terminalPath, invalidOrigin), defaultTerminalUrl);
  }

  const res = await api.getResults(12);
  assert.equal(res.results.length, 1);
  assert.equal(res.results[0].lab, 's4');
  assert.equal(res.results[0].limits[0].limit, 0.06);
  assert.deepEqual(res.passed_modules, ['s4']);

  assert.equal(mod.normalizeSeatStatus({ status: 'FROZEN' }), 'FROZEN');
  assert.equal(mod.normalizeSeatStatus({ status: 'running', frozen: true }), 'FROZEN');
  assert.equal(mod.normalizeSeatStatus({ status: 'provisioning' }), 'PROVISIONING');
});

test('CodeEditor path allowlist, paced chunking, size cap, Lichtblick URL, and Terminal SIGSTOP transcript parsing', async () => {
  const mod = await loadRobolabApiModules();

  assert.equal(mod.PTY_B64_CHUNK_CHARS, 768);
  assert.ok(mod.PTY_B64_PACE_MS >= 15);
  assert.equal(mod.isValidRobolabEditorPath('s2', 'labs/s2/move_robot.py'), true);
  assert.equal(mod.isValidRobolabEditorPath('s2', 'labs/s2/../s1/first_scene.py'), false);
  assert.equal(mod.isValidRobolabEditorPath('s2', 'labs/s2/move_robot.py;rm -rf /'), false);

  const big = 'a'.repeat(300_000);
  assert.equal(mod.buildRobolabSaveCommands('s2', 'labs/s2/move_robot.py', big, 't1'), null);

  const medium = 'print("hello")\r\n'.repeat(200);
  const cmds = mod.buildRobolabSaveCommands('s2', 'labs/s2/move_robot.py', medium, 'tag1');
  assert.ok(Array.isArray(cmds) && cmds.length >= 3);
  for (const line of cmds.slice(1, -1)) {
    const match = line.match(/'([A-Za-z0-9+/=]+)'/);
    assert.ok(match && match[1].length <= 768);
  }
  const finalSaveLine = cmds[cmds.length - 1];
  assert.equal((finalSaveLine.match(/rm -f \/tmp\/\.cr_robo_tag1\.b64/g) ?? []).length, 2);
  assert.equal(
    mod.robolabDraftStorageKey(42, 'a3', 'labs/a3/pick_place.py'),
    'cg_u42_robolab_draft:a3:labs/a3/pick_place.py',
  );

  const viewerUrl = mod.buildTrustedLichtblickUrl(
    'wss://academy.deeptrustxai.com/api/v1/robolab/proxy/ws/foxglove?ticket=t1',
    'camera.json',
    'https://academy.deeptrustxai.com',
  );
  assert.ok(viewerUrl.startsWith('/robolab-viewer/index.html?'));
  assert.ok(viewerUrl.includes('ds=foxglove-websocket'));
  assert.ok(viewerUrl.includes('camera.json'));

  const fallbackUrl = mod.buildTrustedLichtblickUrl(
    'wss://academy.deeptrustxai.com/api/v1/robolab/proxy/ws/foxglove?ticket=t1',
    'https://evil.example/evil.json',
    'https://academy.deeptrustxai.com',
  );
  assert.ok(fallbackUrl.includes('base.json'));
  assert.ok(!fallbackUrl.includes('evil.example'));

  const memStore = new Map();
  const mockStorage = {
    getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => { memStore.set(k, String(v)); },
  };
  mod.seedLichtblickViewerDefaults(mockStorage);
  assert.equal(memStore.get('studio.app-configuration.colorScheme'), '"dark"');
  const seededWs = JSON.parse(memStore.get('fox.workspace'));
  assert.equal(seededWs.version, 1);
  assert.equal(seededWs.state.sidebars.left.open, false);
  assert.equal(seededWs.state.sidebars.right.open, false);

  memStore.set('studio.app-configuration.colorScheme', '"light"');
  memStore.set('fox.workspace', JSON.stringify({ state: { sidebars: { left: { open: true } } }, version: 1 }));
  mod.seedLichtblickViewerDefaults(mockStorage);
  assert.equal(memStore.get('studio.app-configuration.colorScheme'), '"light"');
  assert.equal(JSON.parse(memStore.get('fox.workspace')).state.sidebars.left.open, true);

  assert.deepEqual(mod.parseSeatCheckCommand('seat-check --practice', 's4'), {
    practice: true,
    lab: 's4',
  });
  assert.deepEqual(mod.parseSeatCheckCommand('  seat-check a5', 's1'), {
    practice: false,
    lab: 'a5',
  });
  assert.equal(mod.parseSeatCheckCommand('ls -la', 's1'), null);

  assert.equal(
    mod.matchInterceptedRobolabFile('nano ~/labs/a3/pick_place.py', 'a3'),
    'labs/a3/pick_place.py',
  );
  assert.equal(mod.matchInterceptedRobolabFile('vim /etc/passwd', 'a3'), null);

  const parsed = mod.parseSeatCheckTranscript(
    '[S4 SCORED] PASS  100/100  (14.2s)\n  [OK  ] lidar: walls within 0.02 m\n  [OK  ] imu: az 9.81\n  All sensor checks passed\n  result_id: 9f8e7d6c5b4a3210  attempt: 1\n  sig: deadbeef12345678...\n',
  );
  assert.ok(parsed);
  assert.equal(parsed.lab, 's4');
  assert.equal(parsed.practice, false);
  assert.equal(parsed.passed, true);
  assert.equal(parsed.score, 100);
  assert.equal(parsed.resultId, '9f8e7d6c5b4a3210');
  assert.equal(parsed.checks.length, 2);
});

test('Wave 3 remediation invariants: EdgiOS rejection, recorded_at-first sorting, wide-top layout, logout cleanup, and WCAG contrast', async () => {
  const compat = await loadTsModule('src/components/robolab/browserCompat.ts');
  const edgeIos = compat.detectRobolabBrowser(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/135.0.3179.54 Mobile/15E148 Safari/605.1.15',
    null,
  );
  assert.equal(edgeIos.supported, false);
  assert.notEqual(edgeIos.family, 'edge');

  const mod = await loadRobolabApiModules();
  assert.equal(typeof mod.compareResultsNewestFirst, 'function');
  const sorted = [
    { result_id: 'old-high-attempt', lab: 's1', attempt: 5, passed: false, score: 0, max_score: 100, recorded_at: '2026-11-27T08:00:00Z', checks: [], limits: [] },
    { result_id: 'new-low-attempt', lab: 's1', attempt: 1, passed: true, score: 100, max_score: 100, recorded_at: '2026-11-27T09:30:00Z', checks: [], limits: [] },
    { result_id: 'tie-attempt-2', lab: 's1', attempt: 2, passed: true, score: 100, max_score: 100, recorded_at: '2026-11-27T09:30:00Z', checks: [], limits: [] },
  ].sort(mod.compareResultsNewestFirst);
  assert.equal(sorted[0].result_id, 'tie-attempt-2');
  assert.equal(sorted[1].result_id, 'new-low-attempt');
  assert.equal(sorted[2].result_id, 'old-high-attempt');

  const flipSrc = await readFile(new URL('../src/components/robolab/FlipGrid.tsx', import.meta.url), 'utf8');
  assert.ok(flipSrc.includes("gridTemplateAreas: '\"slot-b slot-b\" \"slot-a slot-c\"'"));
  assert.ok(flipSrc.includes('minmax(380px, auto)'));

  const pageSrc = await readFile(new URL('../src/pages/user/RoboticsLabPage.tsx', import.meta.url), 'utf8');
  assert.ok(pageSrc.includes('min-h-dvh w-full flex-col overflow-y-auto lg:h-dvh lg:overflow-hidden'));
  assert.ok(pageSrc.includes("key={sessionGen || 'standby'}"));
  assert.ok((pageSrc.match(/key=\{sessionGen \|\| 'standby'\}/g) ?? []).length >= 2);
  assert.ok(pageSrc.includes('switchSeqRef'));
  assert.ok(pageSrc.includes('60_000'));
  assert.ok(pageSrc.includes("status: 'STOPPING'"));

  const stageSrc = await readFile(new URL('../src/components/robolab/LichtblickStage.tsx', import.meta.url), 'utf8');
  assert.ok(stageSrc.includes('top-12 right-2.5'));
  assert.ok(stageSrc.includes('pendingGuideOpen'));
  assert.doesNotMatch(stageSrc, /justify-end\s+overflow-x-auto/);
  assert.ok(stageSrc.includes('className="ml-auto flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.06] p-0.5"'));

  const editorSrc = await readFile(new URL('../src/components/robolab/RoboticsCodeEditor.tsx', import.meta.url), 'utf8');
  const unmountCleanupMatch = editorSrc.match(/useEffect\(\(\)\s*=>\s*\{\s*mountedRef\.current\s*=\s*true;\s*return\s*\(\)\s*=>\s*\{([\s\S]*?)\};\s*\},\s*\[\]\);/);
  assert.ok(unmountCleanupMatch, 'RoboticsCodeEditor must have unmount cleanup effect');
  const unmountBody = unmountCleanupMatch[1];
  assert.ok(unmountBody.includes("prevFileKeyRef.current = ''"), 'unmount cleanup must reset prevFileKeyRef for StrictMode remount');
  assert.ok(unmountBody.includes("loadingFileKeyRef.current = ''"), 'unmount cleanup must reset loadingFileKeyRef for StrictMode remount');
  assert.ok(unmountBody.includes("loadedSeatKeyRef.current = ''"), 'unmount cleanup must reset loadedSeatKeyRef for StrictMode remount');
  assert.ok(unmountBody.includes('savingRef.current = false'), 'unmount cleanup must reset savingRef for StrictMode remount');

  const authSrc = await readFile(new URL('../src/context/AuthContext.tsx', import.meta.url), 'utf8');
  assert.ok(authSrc.includes('robolab_lichtblick_intro_seen_v1:'));
  assert.ok(authSrc.includes('cr_robolab_browser_notice_v1'));
  assert.ok(authSrc.includes('fox.workspace'));
  assert.ok(authSrc.includes('studio.app-configuration.colorScheme'));

  const cssSrc = await readFile(new URL('../src/components/robolab/robolab.css', import.meta.url), 'utf8');
  assert.ok(cssSrc.includes('.lite .robolab-lb-guide-popover'));
  assert.ok(cssSrc.includes('.lite .robolab-tour-popover'));
  assert.ok(cssSrc.includes('.lite .robolab-tour-glow'));

  const { ROBOLAB_TOUR_STOPS } = await loadTsModule('src/components/robolab/content/tour.ts');
  assert.equal(ROBOLAB_TOUR_STOPS[4].placement, 'bottom');

  for (const rel of [
    'src/components/robolab/MissionPanel.tsx',
    'src/components/robolab/HelpMascotDock.tsx',
    'src/components/robolab/RoboticsTour.tsx',
    'src/components/robolab/LichtblickGuide.tsx',
    'src/components/robolab/RoboticsTerminalPane.tsx',
    'src/components/robolab/RoboticsCodeEditor.tsx',
    'src/components/robolab/content/labs.ts',
    'src/components/robolab/content/glossary.ts',
  ]) {
    const src = await readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /dark:hover:bg-brand-500(?![/\w-])/, `${rel} must avoid low-contrast dark:hover:bg-brand-500 on white text`);
    assert.doesNotMatch(src, /\bVikram\b/, `${rel} must use unified Ananya/Kavach-3 persona`);
  }
});

async function collectSrcFiles(dirUrl) {
  const entries = await readdir(dirUrl, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const childUrl = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, dirUrl);
    if (entry.isDirectory()) {
      files.push(...(await collectSrcFiles(childUrl)));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(childUrl);
    }
  }
  return files;
}

test('Wave 5 Track 5B invariants: isolated viewer origin, a2 Base 3D, compact Standby, and healthz download gating', async () => {

  const mod = await loadRobolabApiModules();
  assert.equal(mod.ROBOLAB_DEFAULT_LAYOUT.a2, 'base.json');
  assert.equal(mod.ROBOLAB_DEFAULT_LAYOUT.a3, 'manip.json');
  assert.equal(mod.ROBOLAB_DEFAULT_LAYOUT.a5, 'manip.json');

  assert.equal(mod.resolveLichtblickViewerOrigin('https://viewer.deeptrustxai.com/path/ignored'), 'https://viewer.deeptrustxai.com');
  assert.equal(mod.resolveLichtblickViewerOrigin('http://127.0.0.1:4173'), 'http://127.0.0.1:4173');
  assert.equal(mod.resolveLichtblickViewerOrigin('javascript:alert(1)'), null);
  assert.equal(mod.resolveLichtblickViewerOrigin('https://user:pass@evil.example'), null);
  assert.equal(mod.resolveLichtblickViewerOrigin('ftp://evil.example'), null);
  assert.equal(mod.resolveLichtblickViewerOrigin(''), null);

  const isoUrl = mod.buildTrustedLichtblickUrl(
    'wss://academy.deeptrustxai.com/api/v1/robolab/proxy/ws/foxglove?ticket=t9',
    'camera.json',
    'https://academy.deeptrustxai.com',
    'https://viewer.deeptrustxai.com',
  );
  assert.ok(isoUrl.startsWith('https://viewer.deeptrustxai.com/robolab-viewer/index.html?'));
  assert.ok(isoUrl.includes(encodeURIComponent('https://viewer.deeptrustxai.com/robolab-viewer/layouts/camera.json')));

  const badIsoUrl = mod.buildTrustedLichtblickUrl(
    'wss://academy.deeptrustxai.com/api/v1/robolab/proxy/ws/foxglove?ticket=t9',
    'camera.json',
    'https://academy.deeptrustxai.com',
    'javascript:alert(1)',
  );
  assert.ok(badIsoUrl.startsWith('/robolab-viewer/index.html?'));


  const labsSrc = await readFile(new URL('../src/components/robolab/content/labs.ts', import.meta.url), 'utf8');
  const a2Block = labsSrc.slice(labsSrc.indexOf('  a2: {'), labsSrc.indexOf('  a3: {'));
  assert.ok(a2Block.includes('Base 3D'), 'a2 brief must guide learners to Base 3D layout');
  assert.doesNotMatch(a2Block, /Arm & Grip|Manip 3D/);

  const termSrc = await readFile(new URL('../src/components/robolab/RoboticsTerminalPane.tsx', import.meta.url), 'utf8');
  assert.ok(termSrc.includes('aria-label={seatStatus === \'RUNNING\' ? \'Reconnecting\' : \'Standby\'}'));

  const pageSrc = await readFile(new URL('../src/pages/user/RoboticsLabPage.tsx', import.meta.url), 'utf8');
  assert.ok(pageSrc.includes('getHealthz'));
  assert.ok(pageSrc.includes('serverDownloadEnabled'));

  const dockSrc = await readFile(new URL('../src/components/robolab/HelpMascotDock.tsx', import.meta.url), 'utf8');
  assert.ok(dockSrc.includes('downloadFeatureEnabled'));

  const guideSrc = await readFile(new URL('../src/components/robolab/LichtblickGuide.tsx', import.meta.url), 'utf8');
  assert.ok(guideSrc.includes('isCrossOriginViewerIframe'));
});
