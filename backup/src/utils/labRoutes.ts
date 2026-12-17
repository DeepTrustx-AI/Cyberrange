export const ragEnabled = import.meta.env?.VITE_RAG_LAB === '1';

// Where the student app opens each lab.
export function labPath(labId: string): string {
  const id = labId.toLowerCase();
  const compact = id.replace(/[\s_-]+/g, '');

  if (ragEnabled && id === 'rag-lab') return '/labs/rag-lab';
  if (id === 'linux-security-workshop') return '/labs/linux-security-workshop';
  if (id === 'race-conditions-lab') return '/labs/race-conditions-lab';
  if (compact === 'linuxsysadminlab') return '/labs/linux-sysadmin';
  if (compact === 'commandlinelab') return '/labs/command-line-lab/session/sess-cll-01';
  if (compact === 'cryptographylab') return '/labs/cryptography-lab/session/sess-crypto-01';
  if (compact === 'complianceportal') return '/labs/compliance-portal/session/sess-compliance-01';
  if (id === 'live-kubernetes-security-lab') return '/labs/live-kubernetes-security-lab';
  if (id === 'kubernetes-drift-lab') return '/labs/kubernetes-drift-lab';
  if (id === 'cloud-static-security-lab') return '/labs/cloud-static-security-lab';
  if (id === 'vulnshop') return '/labs/vulnshop';
  if (id === 'cisf-honeypot') return '/labs/cisf-honeypot';
  if (id === 'ot-power-grid') return '/labs/ot-power-grid';
  if (id === 'robolab-lime') return '/labs/robolab-lime';
  if (compact.includes('cloud')) return '/labs/cloud-security-lab/session/sess-cloud-01';
  if (id === 'lab1-recon' || id === 'recon-lab') return '/labs/lab1-recon/session/sess-recon-01';
  if (id === 'techcorp-sysadmin-labs' || id.includes('puzzle')) return '/puzzle';
  return `/labs/${labId}/session/sess-123`;
}

const ASSIGNMENT_SCOPED_LABS = new Set([
  'live-kubernetes-security-lab',
  'ot-power-grid',
  'ot-railroad-north',
  'ot-water-treatment',
  'ot-security-lab',
]);

// Where an assignment opens its lab. Assignment-scoped live labs pass their assignment ID.
export function assignmentLabPath(labId: string, assignmentId: number): string {
  const path = labPath(labId);
  if (labId === 'robolab-lime' || (ragEnabled && labId === 'rag-lab')) return `${path}?assignment_id=${assignmentId}`;
  return ASSIGNMENT_SCOPED_LABS.has(labId)
    ? `${path}?assignment_id=${assignmentId}`
    : path;
}
