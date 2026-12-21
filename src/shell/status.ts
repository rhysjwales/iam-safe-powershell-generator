/** Shared status helpers for IAM exports. */

const INACTIVE_WORDS = [
  'disabled',
  'inactive',
  'terminated',
  'leaver',
  'left',
  'false',
  'no',
  'n',
  '0',
  'locked',
  'deprovisioned',
  'suspended',
  'closed',
  'deleted',
  'offboarded',
  'ended',
];

const ACTIVE_WORDS = ['enabled', 'active', 'true', 'yes', 'y', '1', 'current', 'employed', 'open'];

export type StatusKind = 'active' | 'inactive' | 'unknown';

/** Classifies a free-text status or enabled flag. Blank values are unknown. */
export function classifyStatus(value: string | undefined): StatusKind {
  const v = (value ?? '').trim().toLowerCase();
  if (v === '') return 'unknown';
  if (INACTIVE_WORDS.includes(v)) return 'inactive';
  if (ACTIVE_WORDS.includes(v)) return 'active';
  if (/disabl|inactiv|terminat|leaver|left|former|suspend|deprovision/.test(v)) return 'inactive';
  if (/activ|enabl/.test(v)) return 'active';
  return 'unknown';
}

export function isInactive(value: string | undefined): boolean {
  return classifyStatus(value) === 'inactive';
}

/** Blank status is treated as active, because many exports only list active accounts. */
export function isActiveOrBlank(value: string | undefined): boolean {
  return classifyStatus(value) !== 'inactive';
}

export function normaliseKey(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

/** Normalises a username: strips DOMAIN\ prefix or @domain suffix, lowercases and removes spaces. */
export function normaliseUsername(value: string | undefined): string {
  let v = (value ?? '').trim().toLowerCase();
  if (v.includes('\\')) v = v.slice(v.lastIndexOf('\\') + 1);
  if (v.includes('@')) v = v.slice(0, v.indexOf('@'));
  return v.replace(/\s+/g, '');
}

/** Normalises an access level or entitlement name for comparison. */
export function normaliseLevel(value: string | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ');
}
