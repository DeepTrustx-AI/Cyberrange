export type RobolabBrowserFamily = 'chrome' | 'edge' | 'chromium' | 'firefox' | 'safari' | 'other';

export interface RobolabBrowserInfo {
  family: RobolabBrowserFamily;
  label: string;
  version: number | null;
  supported: boolean;
  reason: string;
}

export const ROBOLAB_BROWSER_NOTICE_KEY = 'cr_robolab_browser_notice_v1';
export const ROBOLAB_MIN_CHROMIUM_VERSION = 130;

interface BrandEntry {
  brand: string;
  version?: string;
}

interface NavigatorWithUAData extends Navigator {
  userAgentData?: {
    brands?: ReadonlyArray<BrandEntry>;
  };
}

function parseMajor(raw: string | undefined): number | null {
  if (!raw) return null;
  const match = raw.match(/(\d+)/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function buildChromiumResult(
  family: 'chrome' | 'edge' | 'chromium',
  label: string,
  version: number | null,
): RobolabBrowserInfo {
  const supported = version === null || version >= ROBOLAB_MIN_CHROMIUM_VERSION;
  return {
    family,
    label,
    version,
    supported,
    reason: supported
      ? 'Ready for 3D simulation'
      : `Update ${label} to Chromium v${ROBOLAB_MIN_CHROMIUM_VERSION} or newer for the best 3D simulation experience.`,
  };
}

export function detectRobolabBrowser(
  uaInput?: string,
  brandsInput?: ReadonlyArray<BrandEntry> | null,
): RobolabBrowserInfo {
  const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorWithUAData) : null;
  const ua = uaInput ?? nav?.userAgent ?? '';
  const brands = brandsInput !== undefined ? brandsInput : (nav?.userAgentData?.brands ?? null);

  if (Array.isArray(brands) && brands.length > 0) {
    const edgeBrand = brands.find((b) => /microsoft edge/i.test(b.brand));
    if (edgeBrand) {
      return buildChromiumResult('edge', 'Microsoft Edge', parseMajor(edgeBrand.version));
    }
    const operaBrand = brands.find((b) => /\bopera\b/i.test(b.brand));
    const chromiumBrand = brands.find((b) => /\bchromium\b/i.test(b.brand));
    if (operaBrand) {
      return buildChromiumResult(
        'chromium',
        'Opera (Chromium)',
        parseMajor(chromiumBrand?.version ?? operaBrand.version),
      );
    }
    const braveBrand = brands.find((b) => /\bbrave\b/i.test(b.brand));
    if (braveBrand) {
      return buildChromiumResult(
        'chromium',
        'Brave (Chromium)',
        parseMajor(chromiumBrand?.version ?? braveBrand.version),
      );
    }
    const vivaldiBrand = brands.find((b) => /\bvivaldi\b/i.test(b.brand));
    if (vivaldiBrand) {
      return buildChromiumResult(
        'chromium',
        'Vivaldi (Chromium)',
        parseMajor(chromiumBrand?.version ?? vivaldiBrand.version),
      );
    }
    const chromeBrand = brands.find((b) => /google chrome/i.test(b.brand));
    if (chromeBrand && !/opr\/|opera|vivaldi/i.test(ua)) {
      return buildChromiumResult('chrome', 'Google Chrome', parseMajor(chromeBrand.version));
    }
    if (chromiumBrand) {
      return buildChromiumResult('chromium', 'Chromium browser', parseMajor(chromiumBrand.version));
    }
  }

  const edgeIosMatch = ua.match(/EdgiOS\/(\d+)/i);
  if (edgeIosMatch) {
    return {
      family: 'other',
      label: 'Microsoft Edge (iOS)',
      version: parseMajor(edgeIosMatch[1]),
      supported: false,
      reason:
        'Microsoft Edge on iOS uses WebKit rather than Chromium; open Kavach-3 on desktop Chrome, Edge, or another Chromium-based browser (v130+) for full 3D support.',
    };
  }

  const edgeMatch = ua.match(/Edg(?:A)?\/(\d+)/i);
  if (edgeMatch) {
    return buildChromiumResult('edge', 'Microsoft Edge', parseMajor(edgeMatch[1]));
  }

  const firefoxMatch = ua.match(/(?:Firefox|FxiOS)\/(\d+)/i);
  if (firefoxMatch) {
    return {
      family: 'firefox',
      label: 'Mozilla Firefox',
      version: parseMajor(firefoxMatch[1]),
      supported: false,
      reason:
        'Lichtblick 3D requires Chrome, Edge, or another Chromium-based browser; Firefox displays an unsupported-browser banner and lacks parallel WebGL shader compilation.',
    };
  }

  const chromeMatch = ua.match(/(?:Chrome|Chromium)\/(\d+)/i);
  if (chromeMatch) {
    const version = parseMajor(chromeMatch[1]);
    if (/OPR\/|Opera/i.test(ua)) {
      return buildChromiumResult('chromium', 'Opera (Chromium)', version);
    }
    if (/Vivaldi\//i.test(ua)) {
      return buildChromiumResult('chromium', 'Vivaldi (Chromium)', version);
    }
    if (/Brave\//i.test(ua)) {
      return buildChromiumResult('chromium', 'Brave (Chromium)', version);
    }
    if (/Chromium\//i.test(ua)) {
      return buildChromiumResult('chromium', 'Chromium', version);
    }
    return buildChromiumResult('chrome', 'Google Chrome', version);
  }

  if (/Safari\//i.test(ua) && !/Chrome\/|Chromium\/|Edg\//i.test(ua)) {
    const verMatch = ua.match(/Version\/(\d+)/i);
    return {
      family: 'safari',
      label: 'Apple Safari',
      version: parseMajor(verMatch?.[1]),
      supported: false,
      reason:
        'Lichtblick 3D requires Chrome, Edge, or another Chromium-based browser; Safari triggers an unsupported-browser warning and has limited 3D viewer and file-picker support.',
    };
  }

  return {
    family: 'other',
    label: 'Current browser',
    version: null,
    supported: false,
    reason:
      'Kavach-3 live 3D simulation runs best on Google Chrome, Microsoft Edge, or other Chromium-based browsers (v130+).',
  };
}

export function hasAckedRobolabBrowserNotice(
  family: RobolabBrowserFamily,
  storage?: Pick<Storage, 'getItem'> | null,
): boolean {
  try {
    const target =
      storage === undefined
        ? typeof window !== 'undefined'
          ? window.localStorage
          : null
        : storage;
    if (!target) return false;
    const raw = target.getItem(ROBOLAB_BROWSER_NOTICE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { ackBrowser?: unknown };
    return parsed?.ackBrowser === family;
  } catch {
    return false;
  }
}

export function ackRobolabBrowserNotice(
  family: RobolabBrowserFamily,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const target =
      storage === undefined
        ? typeof window !== 'undefined'
          ? window.localStorage
          : null
        : storage;
    if (!target) return;
    target.setItem(
      ROBOLAB_BROWSER_NOTICE_KEY,
      JSON.stringify({ ackBrowser: family, dismissedAt: Date.now() }),
    );
  } catch {
    return;
  }
}
