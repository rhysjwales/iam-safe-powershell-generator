import type { Platform, TaskId, TemplateInfo } from './types';

const MOVERS: string[][] = [
  ['carys.morgan', 'TVS-Finance-Ledger-Post', 'TVS-Operations-Scheduler'],
  ['rhys.evans', 'TVS-Finance-Reports', 'TVS-Payroll-Reports'],
  ['ffion.price', 'TVS-CustomerServices-CRM', 'TVS-CustomerServices-Quality'],
  ['owain.davies', 'TVS-Operations-Fleet', 'TVS-IT-Ticketing'],
  ['seren.rees', 'TVS-Payroll-System', 'TVS-Finance-Ledger-Read'],
  ['gethin.lewis', 'TVS-IT-RemoteSupport', 'TVS-IT-Server-Admin'],
  ['elin.hughes', 'TVS-HR-Portal', 'TVS-HR-Records'],
  ['iwan.thomas', 'TVS-Operations-Warehouse', 'TVS-Operations-Fleet'],
  ['nia.jones', 'TVS-CustomerServices-Telephony', 'TVS-CustomerServices-Complaints'],
  ['dylan.williams', 'TVS-Finance-Approver', 'TVS-Finance-Reports'],
  ['megan.bevan', 'TVS-HR-Recruitment', 'TVS-HR-Portal'],
  ['tomos.prosser', 'TVS-IT-Ticketing', 'TVS-Operations-Scheduler'],
];

export const TEMPLATES: TemplateInfo[] = [
  {
    id: 'PSG-01',
    name: 'Mover clean-up: remove old department groups, add new ones',
    guard: 'Snapshot of current groups before changes',
    readOnly: false,
    defaultCsv: './movers.csv',
    columns: [
      { key: 'user', defaultName: 'SamAccountName', label: 'User column' },
      { key: 'oldGroup', defaultName: 'OldGroup', label: 'Old group column' },
      { key: 'newGroup', defaultName: 'NewGroup', label: 'New group column' },
    ],
    sampleHeaders: ['SamAccountName', 'OldGroup', 'NewGroup'],
    sampleRows: MOVERS,
    description: 'For each mover, removes the old department group and adds the new one, after saving a snapshot of current group memberships.',
  },
  {
    id: 'PSG-02',
    name: 'Leaver or stale-account disable',
    guard: 'Skips accounts on a protected-accounts list',
    readOnly: false,
    defaultCsv: './leavers.csv',
    columns: [{ key: 'user', defaultName: 'SamAccountName', label: 'User column' }],
    sampleHeaders: ['SamAccountName'],
    sampleRows: [['huw.watkins'], ['lowri.howells'], ['gareth.vaughan'], ['svc.shared.backup'], ['breakglass01'], ['angharad.llewellyn']],
    description: 'Disables leaver or stale accounts, skipping any account on the protected list, and records which accounts were enabled before.',
  },
  {
    id: 'PSG-03',
    name: 'Bulk group membership report',
    guard: 'Read-only, exports CSV',
    readOnly: true,
    defaultCsv: './groups.csv',
    columns: [{ key: 'group', defaultName: 'GroupName', label: 'Group column' }],
    sampleHeaders: ['GroupName'],
    sampleRows: [['TVS-Finance-Ledger-Post'], ['TVS-Operations-Fleet'], ['TVS-IT-Server-Admin'], ['TVS-HR-Portal']],
    description: 'Exports the members of each listed group to a CSV report. Makes no changes.',
  },
  {
    id: 'PSG-04',
    name: 'Group decommission: list members, then remove the group',
    guard: 'Exports members first; never deletes without -Execute',
    readOnly: false,
    defaultCsv: './groups-to-retire.csv',
    columns: [{ key: 'group', defaultName: 'GroupName', label: 'Group column' }],
    sampleHeaders: ['GroupName'],
    sampleRows: [['TVS-Legacy-Finance-Old'], ['TVS-Legacy-Ops-Old'], ['TVS-Project-Migration-Temp']],
    description: 'Exports the members of each group, then removes the group. Members are always exported before anything is removed.',
  },
  {
    id: 'PSG-05',
    name: 'Bulk access grant from a request CSV',
    guard: 'Checks the group exists before adding',
    readOnly: false,
    defaultCsv: './access-requests.csv',
    columns: [
      { key: 'user', defaultName: 'SamAccountName', label: 'User column' },
      { key: 'group', defaultName: 'GroupName', label: 'Group column' },
    ],
    sampleHeaders: ['SamAccountName', 'GroupName'],
    sampleRows: [
      ['rhian.meredith', 'TVS-Finance-Reports'],
      ['steffan.bowen', 'TVS-Operations-Scheduler'],
      ['eleri.parry', 'TVS-HR-Records'],
      ['aled.griffiths', 'TVS-IT-Ticketing'],
      ['cerys.edwards', 'TVS-CustomerServices-CRM'],
    ],
    description: 'Adds each user to the requested group after checking that the group exists, and records memberships before the change.',
  },
  {
    id: 'PSG-06',
    name: 'AD or Entra user and group export for audit',
    guard: 'Read-only',
    readOnly: true,
    defaultCsv: '',
    columns: [],
    sampleHeaders: [],
    sampleRows: [],
    description: 'Exports all users and groups, plus group memberships, to CSV files for audit evidence. Makes no changes and needs no input CSV.',
  },
];

export function templateFor(id: TaskId): TemplateInfo {
  return TEMPLATES.find((t) => t.id === id)!;
}

/** Default column names differ slightly for Entra ID, which usually keys on user principal name and object ID. */
export function defaultColumns(id: TaskId, platform: Platform): Record<string, string> {
  const t = templateFor(id);
  const cols: Record<string, string> = {};
  for (const c of t.columns) {
    cols[c.key] = platform === 'entra' && c.key === 'user' ? 'UserPrincipalName' : c.defaultName;
  }
  return cols;
}

export function sampleCsvFor(id: TaskId, platform: Platform, columns: Record<string, string>): { name: string; text: string } {
  const t = templateFor(id);
  if (t.sampleHeaders.length === 0) return { name: '', text: '' };
  const headers = t.columns.map((c) => columns[c.key] || c.defaultName);
  const rows = t.sampleRows.map((r) =>
    r.map((v, i) => (platform === 'entra' && t.columns[i]?.key === 'user' && !v.includes('@') ? `${v}@taffvalley.example` : v)),
  );
  const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const text = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
  return { name: t.defaultCsv.replace(/^\.\//, ''), text };
}

export const DEMO_PROTECTED_ACCOUNTS = ['breakglass01', 'svc.shared.backup', 'adm.domain.admin'];
