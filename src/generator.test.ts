import { describe, expect, it } from 'vitest';
import { DEFAULT_SAFETY, demoConfig, generateScript, psLiteral } from './generator';
import { TEMPLATES, defaultColumns } from './templates/catalogue';
import type { Platform, TaskId } from './templates/types';

const TASKS: TaskId[] = ['PSG-01', 'PSG-02', 'PSG-03', 'PSG-04', 'PSG-05', 'PSG-06'];
const PLATFORMS: Platform[] = ['ad', 'entra'];

const build = (task: TaskId, platform: Platform, safety = { ...DEFAULT_SAFETY }, protectedAccounts = ['breakglass01', 'svc.shared.backup', 'adm.domain.admin'], columns?: Record<string, string>) =>
  generateScript({ task, platform, inputCsv: templateDefault(task), columns: columns ?? defaultColumns(task, platform), safety, protectedAccounts });

function templateDefault(task: TaskId): string {
  return TEMPLATES.find((t) => t.id === task)!.defaultCsv;
}


describe('safety defaults for every template and platform', () => {
  for (const task of TASKS) {
    for (const platform of PLATFORMS) {
      it(`${task} ${platform} is dry run by default with SupportsShouldProcess`, () => {
        const { script } = build(task, platform);
        expect(script).toContain('[CmdletBinding(SupportsShouldProcess = $true');
        expect(script).toContain('[switch]$Execute');
        expect(script).toContain('$WhatIfPreference = -not $Execute');
        expect(script).not.toMatch(/Get-Credential/i);
        expect(script).not.toMatch(/ConvertTo-SecureString\s+-AsPlainText/i);
        expect(script).not.toMatch(/-Password\b/i);
      });
    }
  }
});

describe('template behaviour', () => {
  it('PSG-01 ad removes the old group and adds the new one inside ShouldProcess, after a snapshot', () => {
    const { script, rollbackScript } = build('PSG-01', 'ad');
    expect(script).toContain('Import-Module ActiveDirectory');
    expect(script.indexOf('rollback-before-')).toBeLessThan(script.indexOf('Remove-ADGroupMember'));
    expect(script).toContain('Remove-ADGroupMember');
    expect(script).toContain('Add-ADGroupMember');
    expect(script).toContain('$row.SamAccountName');
    expect(script).toContain('$safeUser = $row.SamAccountName -replace "\'", "\'\'"');
    expect(rollbackScript).not.toBeNull();
    expect(rollbackScript).toContain('$WhatIfPreference = -not $Execute');
  });

  it('PSG-01 entra uses Graph group membership cmdlets and least scopes', () => {
    const { script, rollbackScript } = build('PSG-01', 'entra');
    expect(script).toContain('Connect-MgGraph');
    expect(script).toContain('GroupMember.ReadWrite.All');
    expect(script).toContain('$row.UserPrincipalName');
    expect(script).toMatch(/Remove-MgGroupMember|Remove-MgGroupMemberByRef/);
    expect(script).toMatch(/New-MgGroupMember/);
    expect(rollbackScript).not.toBeNull();
  });

  for (const platform of PLATFORMS) {
    it(`PSG-02 ${platform} skips protected accounts`, () => {
      const { script } = build('PSG-02', platform, { ...DEFAULT_SAFETY }, ['breakglass01', "o'brien.svc"]);
      expect(script).toContain("$protectedAccounts = @('breakglass01', 'o''brien.svc')");
      expect(script).toContain('Skipping protected account');
      expect(script.indexOf('$protectedAccounts -contains')).toBeLessThan(script.indexOf(platform === 'ad' ? 'Disable-ADAccount' : 'Update-MgUser'));
    });
  }

  for (const platform of PLATFORMS) {
    it(`PSG-03 ${platform} is read-only and exports a report`, () => {
      const { script, rollbackScript } = build('PSG-03', platform);
      expect(script).toContain('group-membership-report-');
      expect(script).not.toMatch(/(Add|Remove|Set|Disable|Enable)-(AD|Mg)/);
      expect(rollbackScript).toBeNull();
    });

    it(`PSG-04 ${platform} exports members before removing groups`, () => {
      const { script } = build('PSG-04', platform);
      const remove = platform === 'ad' ? 'Remove-ADGroup -Identity' : 'Remove-MgGroup';
      expect(script).toContain('members-before-removal-');
      expect(script.indexOf('members-before-removal-')).toBeLessThan(script.indexOf(remove));
    });

    it(`PSG-05 ${platform} checks the group exists before adding`, () => {
      const { script } = build('PSG-05', platform);
      expect(script).toContain('group not found');
      expect(script.indexOf('group not found')).toBeLessThan(script.indexOf(platform === 'ad' ? 'Add-ADGroupMember' : 'New-MgGroupMember'));
    });

    it(`PSG-06 ${platform} is a read-only audit export needing no input CSV`, () => {
      const { script, rollbackScript, sampleCsv } = build('PSG-06', platform);
      expect(script).not.toContain('Import-Csv');
      expect(script).not.toMatch(/(Add|Remove|Set|Disable|Enable|Update)-(AD|Mg)/);
      expect(rollbackScript).toBeNull();
      expect(sampleCsv).toBe('');
    });
  }
});

describe('safety options', () => {
  it('turns the transcript and rollback off when the options are off', () => {
    const on = build('PSG-01', 'ad');
    expect(on.script).toContain('Start-Transcript');
    expect(on.rollbackScript).not.toBeNull();
    const off = build('PSG-01', 'ad', { transcript: false, rollbackSnapshot: false, confirmPrompt: false });
    expect(off.script).not.toContain('Start-Transcript');
    expect(off.rollbackScript).toBeNull();
    expect(off.script).toContain("$WhatIfPreference = -not $Execute");
    expect(off.script).toContain("ConfirmImpact = 'Low'");
    expect(on.script).toContain("ConfirmImpact = 'High'");
  });

  it('lists the safety checklist with dry run always on', () => {
    const { checklist } = build('PSG-02', 'ad');
    expect(checklist.length).toBeGreaterThanOrEqual(4);
    expect(checklist.find((c) => /dry run/i.test(c.label))?.on).toBe(true);
  });
});

describe('escaping and demo', () => {
  it('escapes single quotes and newlines inside PowerShell literals', () => {
    expect(psLiteral("o'brien")).toBe("'o''brien'");
    expect(psLiteral("a\n'); Remove-Item C:\\ -Recurse; #")).not.toContain('\n');
    expect(psLiteral('\u2018x\u2019')).toBe("'\u2018\u2018x\u2019\u2019'");
  });

  it('does not write crafted column names into the script', () => {
    const { script, warnings } = build('PSG-01', 'ad', { ...DEFAULT_SAFETY }, [], { user: 'Sam; Remove-Item', oldGroup: 'OldGroup', newGroup: 'NewGroup' });
    expect(script).not.toContain('Remove-Item');
    expect(script).toContain('$row.SamAccountName');
    expect(warnings.length).toBe(1);
  });

  it('uses custom column names when they are simple identifiers', () => {
    const { script } = build('PSG-05', 'ad', { ...DEFAULT_SAFETY }, [], { user: 'Login', group: 'Target_Group' });
    expect(script).toContain('$row.Login');
    expect(script).toContain('$row.Target_Group');
  });

  it('loads the demo mover clean-up with 12 Taff Valley Services rows', () => {
    const d = demoConfig();
    expect(d.task).toBe('PSG-01');
    expect(d.platform).toBe('ad');
    const r = generateScript(d);
    const lines = r.sampleCsv.trim().split(/\r?\n/);
    expect(lines[0]).toBe('SamAccountName,OldGroup,NewGroup');
    expect(lines.length - 1).toBe(12);
    expect(r.sampleCsv).toContain('TVS-');
    expect(r.fileName).toBe('mover-cleanup-ad.ps1');
    expect(r.explanation.length).toBeGreaterThanOrEqual(3);
  });

  it('uses @taffvalley.example addresses in Entra sample data', () => {
    const r = build('PSG-02', 'entra');
    expect(r.sampleCsv).toContain('@taffvalley.example');
    expect(r.sampleCsv.trim().split(/\r?\n/).length - 1).toBe(6);
  });
});
