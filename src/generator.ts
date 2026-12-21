/**
 * Safe IAM PowerShell Script Generator (-WhatIf Edition).
 * Builds PowerShell scripts for routine IAM tasks with dry run by default, logging, snapshots and rollback.
 * Pure functions: the script text is built in memory and never executed here.
 */
import { DEMO_PROTECTED_ACCOUNTS, defaultColumns, sampleCsvFor, templateFor } from './templates/catalogue';
import type {
  ChecklistItem,
  ExplanationBlock,
  GeneratedScript,
  GeneratorConfig,
  Platform,
  SafetyOptions,
  TaskId,
} from './templates/types';

export const DEFAULT_SAFETY: SafetyOptions = { transcript: true, rollbackSnapshot: true, confirmPrompt: true };

/**
 * Returns a PowerShell single-quoted literal. Single-quoted strings never expand variables or subexpressions,
 * and every quote character is doubled, so a crafted value cannot break out and become a command.
 */
export function psLiteral(value: string): string {
  const cleaned = value.replace(/[\r\n\u0085\u2028\u2029]+/g, ' ');
  const escaped = cleaned.replace(/['\u2018\u2019\u201A\u201B]/g, (q) => q + q);
  return `'${escaped}'`;
}

/** Safe file-name stem for logs and output files. */
function slug(task: TaskId): string {
  return {
    'PSG-01': 'mover-cleanup',
    'PSG-02': 'leaver-disable',
    'PSG-03': 'group-membership-report',
    'PSG-04': 'group-decommission',
    'PSG-05': 'bulk-access-grant',
    'PSG-06': 'audit-export',
  }[task];
}

/** Makes a CSV file name safe to place inside a single-quoted literal. */
export function safeCsvName(name: string, fallback: string): string {
  const trimmed = name.trim();
  if (!trimmed) return fallback;
  return trimmed;
}

const isEntra = (p: Platform) => p === 'entra';

function platformName(p: Platform): string {
  return isEntra(p) ? 'Entra ID (Microsoft Graph PowerShell)' : 'Active Directory';
}

function connectBlock(task: TaskId, platform: Platform, readOnly: boolean): string[] {
  if (!isEntra(platform)) {
    return ['# Uses the ActiveDirectory module and your current Windows sign-in. No credentials are stored in this script.', 'Import-Module ActiveDirectory -ErrorAction Stop', ''];
  }
  const scopes = new Set<string>();
  if (task === 'PSG-01' || task === 'PSG-05') {
    scopes.add('GroupMember.ReadWrite.All');
    scopes.add('Group.Read.All');
    scopes.add('User.Read.All');
  } else if (task === 'PSG-02') {
    scopes.add('User.EnableDisableAccount.All');
    scopes.add('User.Read.All');
  } else if (task === 'PSG-04') {
    scopes.add(readOnly ? 'Group.Read.All' : 'Group.ReadWrite.All');
    scopes.add('GroupMember.Read.All');
  } else {
    scopes.add('GroupMember.Read.All');
    scopes.add('Group.Read.All');
    scopes.add('User.Read.All');
  }
  const list = [...scopes].map(psLiteral).join(', ');
  return [
    '# Connects with only the Microsoft Graph scopes this task needs. No credentials are stored in this script.',
    `Connect-MgGraph -Scopes ${list} -NoWelcome`,
    '',
  ];
}

interface Ctx {
  cfg: GeneratorConfig;
  col: (key: string) => string;
  slug: string;
  readOnly: boolean;
}

function userIdExpr(ctx: Ctx): string {
  return `$row.${ctx.col('user')}`;
}

function validationBlock(ctx: Ctx): string[] {
  const t = templateFor(ctx.cfg.task);
  if (t.columns.length === 0) return [];
  const required = t.columns.map((c) => psLiteral(ctx.col(c.key))).join(', ');
  return [
    '# Input validation: stop with a clear message if the CSV or a required column is missing',
    `$InputCsv = ${psLiteral(safeCsvName(ctx.cfg.inputCsv, t.defaultCsv))}`,
    'if (-not (Test-Path -LiteralPath $InputCsv)) {',
    '    throw "Input CSV not found: $InputCsv"',
    '}',
    '$rows = @(Import-Csv -LiteralPath $InputCsv)',
    'if ($rows.Count -eq 0) {',
    '    throw "Input CSV has no data rows: $InputCsv"',
    '}',
    `$requiredColumns = @(${required})`,
    '$presentColumns = @($rows[0].PSObject.Properties.Name)',
    '$missingColumns = @($requiredColumns | Where-Object { $presentColumns -notcontains $_ })',
    'if ($missingColumns.Count -gt 0) {',
    '    throw ("Input CSV is missing required column(s): " + ($missingColumns -join \', \'))',
    '}',
    'Write-Host ("Loaded " + $rows.Count + " row(s) from $InputCsv")',
    '',
  ];
}

function snapshotPath(name: string): string {
  return `(Join-Path $logDir "${name}-$stamp.csv")`;
}

function moverBody(ctx: Ctx): string[] {
  const entra = isEntra(ctx.cfg.platform);
  const u = userIdExpr(ctx);
  const oldG = `$row.${ctx.col('oldGroup')}`;
  const newG = `$row.${ctx.col('newGroup')}`;
  const L: string[] = [];
  if (ctx.cfg.safety.rollbackSnapshot) {
    L.push('# 1. Snapshot current state first, so every change can be rolled back');
    if (entra) {
      L.push(
        '$rows | ForEach-Object {',
        `    $upn = $_.${ctx.col('user')}`,
        '    $user = Get-MgUser -UserId $upn -ErrorAction SilentlyContinue',
        '    if ($user) {',
        '        Get-MgUserMemberOf -UserId $user.Id -All | ForEach-Object {',
        '            [pscustomobject]@{ UserPrincipalName = $upn; GroupId = $_.Id; GroupName = $_.AdditionalProperties[\'displayName\'] }',
        '        }',
        '    }',
        `} | Export-Csv -LiteralPath ${snapshotPath('rollback-before')} -NoTypeInformation`,
      );
    } else {
      L.push(
        `$rows | ForEach-Object { Get-ADPrincipalGroupMembership -Identity $_.${ctx.col('user')} } |`,
        `    Export-Csv -LiteralPath ${snapshotPath('rollback-before')} -NoTypeInformation`,
      );
    }
    L.push('');
  }
  L.push('# 2. Apply the mover changes (dry run unless -Execute is passed)');
  L.push('$rollback = New-Object System.Collections.Generic.List[object]');
  L.push('foreach ($row in $rows) {');
  if (entra) {
    L.push(
      `    $user = Get-MgUser -UserId ${u} -ErrorAction SilentlyContinue`,
      `    $old = Get-MgGroup -Filter ("displayName eq '" + (${oldG} -replace "'", "''") + "'") -ErrorAction SilentlyContinue | Select-Object -First 1`,
      `    $new = Get-MgGroup -Filter ("displayName eq '" + (${newG} -replace "'", "''") + "'") -ErrorAction SilentlyContinue | Select-Object -First 1`,
      '    if (-not $user -or -not $old -or -not $new) {',
      `        Write-Warning ("Skipping " + ${u} + ": user, old group or new group not found")`,
      '        continue',
      '    }',
      `    if ($PSCmdlet.ShouldProcess(${u}, ("Remove from " + ${oldG}))) {`,
      '        Remove-MgGroupMemberByRef -GroupId $old.Id -DirectoryObjectId $user.Id',
      `        $rollback.Add([pscustomobject]@{ Action = 'Add'; User = ${u}; Group = ${oldG} })`,
      '    }',
      `    if ($PSCmdlet.ShouldProcess(${u}, ("Add to " + ${newG}))) {`,
      '        $ref = @{ "@odata.id" = "https://graph.microsoft.com/v1.0/directoryObjects/" + $user.Id }',
      '        New-MgGroupMemberByRef -GroupId $new.Id -BodyParameter $ref',
      `        $rollback.Add([pscustomobject]@{ Action = 'Remove'; User = ${u}; Group = ${newG} })`,
      '    }',
    );
  } else {
    L.push(
      `    $safeUser = ${u} -replace "'", "''"`,
      `    if (-not (Get-ADUser -Filter "SamAccountName -eq '$safeUser'" -ErrorAction SilentlyContinue)) {`,
      `        Write-Warning ("Skipping " + ${u} + ": user not found")`,
      '        continue',
      '    }',
      `    if ($PSCmdlet.ShouldProcess(${u}, ("Remove from " + ${oldG}))) {`,
      `        Remove-ADGroupMember -Identity ${oldG} -Members ${u} -Confirm:$false`,
      `        $rollback.Add([pscustomobject]@{ Action = 'Add'; User = ${u}; Group = ${oldG} })`,
      '    }',
      `    if ($PSCmdlet.ShouldProcess(${u}, ("Add to " + ${newG}))) {`,
      `        Add-ADGroupMember -Identity ${newG} -Members ${u} -Confirm:$false`,
      `        $rollback.Add([pscustomobject]@{ Action = 'Remove'; User = ${u}; Group = ${newG} })`,
      '    }',
    );
  }
  L.push('}');
  L.push('');
  if (ctx.cfg.safety.rollbackSnapshot) {
    L.push('# 3. Record the reverse of each change that was made, for the rollback script');
    L.push(`$rollback | Export-Csv -LiteralPath (Join-Path $logDir "rollback-actions-$stamp.csv") -NoTypeInformation`);
    L.push('');
  }
  return L;
}

function leaverBody(ctx: Ctx): string[] {
  const entra = isEntra(ctx.cfg.platform);
  const u = userIdExpr(ctx);
  const L: string[] = [];
  const protectedList = ctx.cfg.protectedAccounts.map((p) => p.trim()).filter((p) => p !== '');
  L.push('# Protected accounts that must never be disabled by this script');
  L.push(`$protectedAccounts = @(${protectedList.map(psLiteral).join(', ')})`);
  L.push('');
  if (ctx.cfg.safety.rollbackSnapshot) {
    L.push('# 1. Snapshot current state first, so every change can be rolled back');
    if (entra) {
      L.push(
        `$rows | ForEach-Object { Get-MgUser -UserId $_.${ctx.col('user')} -Property 'id,userPrincipalName,accountEnabled' -ErrorAction SilentlyContinue } |`,
        '    Select-Object Id, UserPrincipalName, AccountEnabled |',
        `    Export-Csv -LiteralPath ${snapshotPath('rollback-before')} -NoTypeInformation`,
      );
    } else {
      L.push(
        `$rows | ForEach-Object { Get-ADUser -Identity $_.${ctx.col('user')} -Properties Enabled -ErrorAction SilentlyContinue } |`,
        '    Select-Object SamAccountName, Enabled |',
        `    Export-Csv -LiteralPath ${snapshotPath('rollback-before')} -NoTypeInformation`,
      );
    }
    L.push('');
  }
  L.push('# 2. Disable accounts (dry run unless -Execute is passed)');
  L.push('$rollback = New-Object System.Collections.Generic.List[object]');
  L.push('foreach ($row in $rows) {');
  L.push(`    $account = ${u}`);
  L.push('    if ([string]::IsNullOrWhiteSpace($account)) { continue }');
  L.push('    if ($protectedAccounts -contains $account -or $protectedAccounts -contains ($account -split \'@\')[0]) {');
  L.push('        Write-Warning ("Skipping protected account: " + $account)');
  L.push('        continue');
  L.push('    }');
  L.push('    if ($PSCmdlet.ShouldProcess($account, "Disable account")) {');
  if (entra) {
    L.push('        Update-MgUser -UserId $account -AccountEnabled:$false');
  } else {
    L.push('        Disable-ADAccount -Identity $account');
  }
  L.push('        $rollback.Add([pscustomobject]@{ Action = \'Enable\'; User = $account })');
  L.push('    }');
  L.push('}');
  L.push('');
  if (ctx.cfg.safety.rollbackSnapshot) {
    L.push('# 3. Record which accounts were disabled, for the rollback script');
    L.push(`$rollback | Export-Csv -LiteralPath (Join-Path $logDir "rollback-actions-$stamp.csv") -NoTypeInformation`);
    L.push('');
  }
  return L;
}

function membershipReportBody(ctx: Ctx): string[] {
  const entra = isEntra(ctx.cfg.platform);
  const g = `$row.${ctx.col('group')}`;
  const L: string[] = ['# Read-only: export the members of each listed group to CSV', '$report = New-Object System.Collections.Generic.List[object]', 'foreach ($row in $rows) {', `    $groupName = ${g}`];
  if (entra) {
    L.push(
      '    $group = Get-MgGroup -Filter ("displayName eq \'" + ($groupName -replace "\'", "\'\'") + "\'") -ErrorAction SilentlyContinue | Select-Object -First 1',
      '    if (-not $group) {',
      '        Write-Warning ("Group not found: " + $groupName)',
      '        $report.Add([pscustomobject]@{ GroupName = $groupName; Member = \'\'; MemberType = \'Group not found\' })',
      '        continue',
      '    }',
      '    Get-MgGroupMember -GroupId $group.Id -All | ForEach-Object {',
      '        $report.Add([pscustomobject]@{ GroupName = $groupName; Member = $_.AdditionalProperties[\'userPrincipalName\']; MemberId = $_.Id; MemberType = ($_.AdditionalProperties[\'@odata.type\'] -replace \'#microsoft.graph.\', \'\') })',
      '    }',
    );
  } else {
    L.push(
      '    $group = Get-ADGroup -Identity $groupName -ErrorAction SilentlyContinue',
      '    if (-not $group) {',
      '        Write-Warning ("Group not found: " + $groupName)',
      '        $report.Add([pscustomobject]@{ GroupName = $groupName; Member = \'\'; MemberType = \'Group not found\' })',
      '        continue',
      '    }',
      '    Get-ADGroupMember -Identity $group.DistinguishedName | ForEach-Object {',
      '        $report.Add([pscustomobject]@{ GroupName = $groupName; Member = $_.SamAccountName; MemberName = $_.Name; MemberType = $_.objectClass })',
      '    }',
    );
  }
  L.push('}');
  L.push(`$reportPath = Join-Path $logDir "group-membership-report-$stamp.csv"`);
  L.push('$report | Export-Csv -LiteralPath $reportPath -NoTypeInformation');
  L.push('Write-Host ("Report written to " + $reportPath)');
  L.push('');
  return L;
}

function decommissionBody(ctx: Ctx): string[] {
  const entra = isEntra(ctx.cfg.platform);
  const g = `$row.${ctx.col('group')}`;
  const L: string[] = [];
  L.push('# 1. Always export members first, so the group can be rebuilt if needed');
  L.push('$members = New-Object System.Collections.Generic.List[object]');
  L.push('$groups = New-Object System.Collections.Generic.List[object]');
  L.push('foreach ($row in $rows) {');
  L.push(`    $groupName = ${g}`);
  if (entra) {
    L.push(
      '    $group = Get-MgGroup -Filter ("displayName eq \'" + ($groupName -replace "\'", "\'\'") + "\'") -ErrorAction SilentlyContinue | Select-Object -First 1',
    );
  } else {
    L.push('    $group = Get-ADGroup -Identity $groupName -Properties Description -ErrorAction SilentlyContinue');
  }
  L.push('    if (-not $group) {');
  L.push('        Write-Warning ("Group not found: " + $groupName)');
  L.push('        continue');
  L.push('    }');
  L.push('    $groups.Add($group)');
  if (entra) {
    L.push(
      '    Get-MgGroupMember -GroupId $group.Id -All | ForEach-Object {',
      '        $members.Add([pscustomobject]@{ GroupName = $groupName; GroupId = $group.Id; MemberId = $_.Id; Member = $_.AdditionalProperties[\'userPrincipalName\'] })',
      '    }',
    );
  } else {
    L.push(
      '    Get-ADGroupMember -Identity $group.DistinguishedName | ForEach-Object {',
      '        $members.Add([pscustomobject]@{ GroupName = $groupName; GroupDN = $group.DistinguishedName; Member = $_.SamAccountName; MemberDN = $_.DistinguishedName })',
      '    }',
    );
  }
  L.push('}');
  L.push(`$members | Export-Csv -LiteralPath (Join-Path $logDir "members-before-removal-$stamp.csv") -NoTypeInformation`);
  if (entra) {
    L.push(`$groups | Select-Object Id, DisplayName, Description | Export-Csv -LiteralPath (Join-Path $logDir "groups-before-removal-$stamp.csv") -NoTypeInformation`);
  } else {
    L.push(`$groups | Select-Object Name, SamAccountName, DistinguishedName, GroupScope, GroupCategory, Description | Export-Csv -LiteralPath (Join-Path $logDir "groups-before-removal-$stamp.csv") -NoTypeInformation`);
  }
  L.push('');
  L.push('# 2. Remove the groups (dry run unless -Execute is passed; never deletes without -Execute)');
  L.push('foreach ($group in $groups) {');
  if (entra) {
    L.push('    if ($PSCmdlet.ShouldProcess($group.DisplayName, "Remove group")) {');
    L.push('        Remove-MgGroup -GroupId $group.Id');
    L.push('    }');
  } else {
    L.push('    if ($PSCmdlet.ShouldProcess($group.DistinguishedName, "Remove group")) {');
    L.push('        Remove-ADGroup -Identity $group.DistinguishedName -Confirm:$false');
    L.push('    }');
  }
  L.push('}');
  L.push('');
  return L;
}

function grantBody(ctx: Ctx): string[] {
  const entra = isEntra(ctx.cfg.platform);
  const u = userIdExpr(ctx);
  const g = `$row.${ctx.col('group')}`;
  const L: string[] = [];
  if (ctx.cfg.safety.rollbackSnapshot) {
    L.push('# 1. Snapshot current memberships first, so every change can be rolled back');
    L.push('$before = New-Object System.Collections.Generic.List[object]');
  }
  L.push('$checked = New-Object System.Collections.Generic.List[object]');
  L.push('foreach ($row in $rows) {');
  L.push(`    $userId = ${u}`);
  L.push(`    $groupName = ${g}`);
  if (entra) {
    L.push('    $group = Get-MgGroup -Filter ("displayName eq \'" + ($groupName -replace "\'", "\'\'") + "\'") -ErrorAction SilentlyContinue | Select-Object -First 1');
    L.push('    $user = Get-MgUser -UserId $userId -ErrorAction SilentlyContinue');
  } else {
    L.push('    $group = Get-ADGroup -Identity $groupName -ErrorAction SilentlyContinue');
    L.push('    $user = Get-ADUser -Identity $userId -ErrorAction SilentlyContinue');
  }
  L.push('    if (-not $group) {');
  L.push('        Write-Warning ("Skipping " + $userId + ": group not found: " + $groupName)');
  L.push('        continue');
  L.push('    }');
  L.push('    if (-not $user) {');
  L.push('        Write-Warning ("Skipping " + $userId + ": user not found")');
  L.push('        continue');
  L.push('    }');
  if (ctx.cfg.safety.rollbackSnapshot) {
    if (entra) {
      L.push('    $isMember = @(Get-MgGroupMember -GroupId $group.Id -All | Where-Object { $_.Id -eq $user.Id }).Count -gt 0');
      L.push('    $before.Add([pscustomobject]@{ User = $userId; Group = $groupName; WasMember = $isMember })');
    } else {
      L.push('    $isMember = @(Get-ADGroupMember -Identity $group.DistinguishedName | Where-Object { $_.SamAccountName -eq $user.SamAccountName }).Count -gt 0');
      L.push('    $before.Add([pscustomobject]@{ User = $userId; Group = $groupName; WasMember = $isMember })');
    }
  }
  L.push('    $checked.Add([pscustomobject]@{ Row = $row; User = $user; Group = $group; UserId = $userId; GroupName = $groupName })');
  L.push('}');
  if (ctx.cfg.safety.rollbackSnapshot) {
    L.push(`$before | Export-Csv -LiteralPath ${snapshotPath('rollback-before')} -NoTypeInformation`);
  }
  L.push('');
  L.push('# 2. Grant access (dry run unless -Execute is passed)');
  L.push('$rollback = New-Object System.Collections.Generic.List[object]');
  L.push('foreach ($item in $checked) {');
  L.push('    if ($PSCmdlet.ShouldProcess($item.UserId, ("Add to " + $item.GroupName))) {');
  if (entra) {
    L.push('        $ref = @{ "@odata.id" = "https://graph.microsoft.com/v1.0/directoryObjects/" + $item.User.Id }');
    L.push('        New-MgGroupMemberByRef -GroupId $item.Group.Id -BodyParameter $ref');
  } else {
    L.push('        Add-ADGroupMember -Identity $item.Group.DistinguishedName -Members $item.User.SamAccountName -Confirm:$false');
  }
  L.push("        $rollback.Add([pscustomobject]@{ Action = 'Remove'; User = $item.UserId; Group = $item.GroupName })");
  L.push('    }');
  L.push('}');
  L.push('');
  if (ctx.cfg.safety.rollbackSnapshot) {
    L.push('# 3. Record the reverse of each change that was made, for the rollback script');
    L.push(`$rollback | Export-Csv -LiteralPath (Join-Path $logDir "rollback-actions-$stamp.csv") -NoTypeInformation`);
    L.push('');
  }
  return L;
}

function auditExportBody(ctx: Ctx): string[] {
  const entra = isEntra(ctx.cfg.platform);
  const L: string[] = ['# Read-only: export users, groups and group memberships for audit evidence'];
  if (entra) {
    L.push(
      '$users = Get-MgUser -All -Property \'id,userPrincipalName,displayName,accountEnabled,createdDateTime\' |',
      '    Select-Object Id, UserPrincipalName, DisplayName, AccountEnabled, CreatedDateTime',
      '$groups = Get-MgGroup -All -Property \'id,displayName,description,securityEnabled,groupTypes\' |',
      '    Select-Object Id, DisplayName, Description, SecurityEnabled',
      '$memberships = foreach ($g in $groups) {',
      '    Get-MgGroupMember -GroupId $g.Id -All | ForEach-Object {',
      '        [pscustomobject]@{ GroupId = $g.Id; GroupName = $g.DisplayName; MemberId = $_.Id; Member = $_.AdditionalProperties[\'userPrincipalName\'] }',
      '    }',
      '}',
    );
  } else {
    L.push(
      '$users = Get-ADUser -Filter * -Properties Enabled, LastLogonDate, Department, Title |',
      '    Select-Object SamAccountName, Name, Enabled, LastLogonDate, Department, Title',
      '$groups = Get-ADGroup -Filter * -Properties Description, GroupScope, GroupCategory |',
      '    Select-Object Name, SamAccountName, DistinguishedName, GroupScope, GroupCategory, Description',
      '$memberships = foreach ($g in $groups) {',
      '    Get-ADGroupMember -Identity $g.DistinguishedName -ErrorAction SilentlyContinue | ForEach-Object {',
      '        [pscustomobject]@{ GroupName = $g.Name; Member = $_.SamAccountName; MemberType = $_.objectClass }',
      '    }',
      '}',
    );
  }
  L.push(`$users | Export-Csv -LiteralPath (Join-Path $logDir "audit-users-$stamp.csv") -NoTypeInformation`);
  L.push(`$groups | Export-Csv -LiteralPath (Join-Path $logDir "audit-groups-$stamp.csv") -NoTypeInformation`);
  L.push(`$memberships | Export-Csv -LiteralPath (Join-Path $logDir "audit-group-memberships-$stamp.csv") -NoTypeInformation`);
  L.push('Write-Host ("Audit exports written to " + $logDir)');
  L.push('');
  return L;
}

function rollbackScript(ctx: Ctx): string | null {
  const task = ctx.cfg.task;
  if (ctx.readOnly || !ctx.cfg.safety.rollbackSnapshot) return null;
  const entra = isEntra(ctx.cfg.platform);
  const L: string[] = [];
  L.push('# Rollback script generated by the Safe IAM PowerShell Generator (-WhatIf Edition).');
  L.push(`# Reverses changes made by ${slug(task)} on ${platformName(ctx.cfg.platform)}.`);
  L.push('# Dry run by default: add -Execute to apply the rollback.');
  L.push("# Point -ActionCsv at the rollback-actions file written by the original run, or for PSG-04 at members-before-removal.");
  L.push("[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'High')]");
  L.push('param(');
  if (task === 'PSG-04') {
    L.push('    [Parameter(Mandatory = $true)][string]$GroupsCsv,');
    L.push('    [Parameter(Mandatory = $true)][string]$MembersCsv,');
  } else {
    L.push('    [Parameter(Mandatory = $true)][string]$ActionCsv,');
  }
  L.push('    [switch]$Execute   # dry run unless -Execute is passed');
  L.push(')');
  L.push('$WhatIfPreference = -not $Execute');
  L.push("$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'");
  L.push("$logDir = Join-Path $PSScriptRoot 'iam-script-logs'");
  L.push('New-Item -ItemType Directory -Path $logDir -Force | Out-Null');
  L.push(`Start-Transcript -Path (Join-Path $logDir "rollback-${slug(task)}-$stamp.log") | Out-Null`);
  L.push('');
  L.push(...connectBlock(task, ctx.cfg.platform, false));
  if (task === 'PSG-04') {
    L.push('$groups = @(Import-Csv -LiteralPath $GroupsCsv)');
    L.push('$members = @(Import-Csv -LiteralPath $MembersCsv)');
    L.push('foreach ($g in $groups) {');
    if (entra) {
      L.push('    if ($PSCmdlet.ShouldProcess($g.DisplayName, "Recreate group")) {');
      L.push('        $new = New-MgGroup -DisplayName $g.DisplayName -Description $g.Description -MailEnabled:$false -MailNickname (($g.DisplayName -replace \'[^A-Za-z0-9]\', \'\')) -SecurityEnabled:$true');
      L.push('        foreach ($m in ($members | Where-Object { $_.GroupName -eq $g.DisplayName })) {');
      L.push('            $ref = @{ "@odata.id" = "https://graph.microsoft.com/v1.0/directoryObjects/" + $m.MemberId }');
      L.push('            New-MgGroupMemberByRef -GroupId $new.Id -BodyParameter $ref');
      L.push('        }');
      L.push('    }');
    } else {
      L.push('    if ($PSCmdlet.ShouldProcess($g.Name, "Recreate group")) {');
      L.push('        New-ADGroup -Name $g.Name -SamAccountName $g.SamAccountName -GroupScope $g.GroupScope -GroupCategory $g.GroupCategory -Description $g.Description');
      L.push('        foreach ($m in ($members | Where-Object { $_.GroupName -eq $g.Name })) {');
      L.push('            Add-ADGroupMember -Identity $g.Name -Members $m.Member -Confirm:$false');
      L.push('        }');
      L.push('    }');
    }
    L.push('}');
  } else {
    L.push('$actions = @(Import-Csv -LiteralPath $ActionCsv)');
    L.push('foreach ($a in $actions) {');
    if (task === 'PSG-02') {
      L.push('    if ($PSCmdlet.ShouldProcess($a.User, "Re-enable account")) {');
      L.push(entra ? '        Update-MgUser -UserId $a.User -AccountEnabled:$true' : '        Enable-ADAccount -Identity $a.User');
      L.push('    }');
    } else {
      L.push('    if ($a.Action -eq \'Add\') {');
      L.push('        if ($PSCmdlet.ShouldProcess($a.User, ("Add back to " + $a.Group))) {');
      if (entra) {
        L.push(
          '            $u = Get-MgUser -UserId $a.User',
          '            $g = Get-MgGroup -Filter ("displayName eq \'" + ($a.Group -replace "\'", "\'\'") + "\'") | Select-Object -First 1',
          '            $ref = @{ "@odata.id" = "https://graph.microsoft.com/v1.0/directoryObjects/" + $u.Id }',
          '            New-MgGroupMemberByRef -GroupId $g.Id -BodyParameter $ref',
        );
      } else {
        L.push('            Add-ADGroupMember -Identity $a.Group -Members $a.User -Confirm:$false');
      }
      L.push('        }');
      L.push('    } elseif ($a.Action -eq \'Remove\') {');
      L.push('        if ($PSCmdlet.ShouldProcess($a.User, ("Remove from " + $a.Group))) {');
      if (entra) {
        L.push(
          '            $u = Get-MgUser -UserId $a.User',
          '            $g = Get-MgGroup -Filter ("displayName eq \'" + ($a.Group -replace "\'", "\'\'") + "\'") | Select-Object -First 1',
          '            Remove-MgGroupMemberByRef -GroupId $g.Id -DirectoryObjectId $u.Id',
        );
      } else {
        L.push('            Remove-ADGroupMember -Identity $a.Group -Members $a.User -Confirm:$false');
      }
      L.push('        }');
      L.push('    }');
    }
    L.push('}');
  }
  L.push('');
  L.push('Stop-Transcript | Out-Null');
  return L.join('\n') + '\n';
}

function explanation(ctx: Ctx): ExplanationBlock[] {
  const t = templateFor(ctx.cfg.task);
  const blocks: ExplanationBlock[] = [
    {
      title: 'Dry run by default',
      text: 'The script uses SupportsShouldProcess and turns $WhatIfPreference on unless -Execute is passed. Running it without -Execute only shows what would change.',
    },
  ];
  if (ctx.cfg.safety.transcript) {
    blocks.push({ title: 'Transcript log', text: 'Start-Transcript records everything the script prints in a timestamped log inside iam-script-logs.' });
  }
  if (t.columns.length > 0) {
    blocks.push({
      title: 'Input validation',
      text: 'The script checks the input CSV exists, has rows, and contains every required column, and stops with a clear message if not.',
    });
  }
  blocks.push({
    title: 'Connection',
    text: isEntra(ctx.cfg.platform)
      ? 'Connect-MgGraph asks only for the Microsoft Graph scopes this task needs. No credentials are stored in the script.'
      : 'The script uses the ActiveDirectory module with your current Windows sign-in. No credentials are stored in the script.',
  });
  const taskText: Record<TaskId, string> = {
    'PSG-01': 'For each mover, the script removes the old group and adds the new group, recording the reverse of each change for rollback.',
    'PSG-02': 'The script disables each listed account unless it is on the protected-accounts list, and records the accounts it disabled.',
    'PSG-03': 'The script reads the members of each listed group and writes them to a CSV report. It makes no changes.',
    'PSG-04': 'The script exports the members and details of each group first, then removes the group. Nothing is deleted without -Execute.',
    'PSG-05': 'The script checks that each user and group exists before adding anyone, and skips rows where either is missing.',
    'PSG-06': 'The script exports users, groups and memberships to CSV files for audit evidence. It makes no changes.',
  };
  blocks.push({ title: `${t.id} ${t.name}`, text: taskText[t.id] });
  if (!t.readOnly && ctx.cfg.safety.rollbackSnapshot) {
    blocks.push({ title: 'Rollback', text: 'A before-state snapshot is exported to CSV, and a separate rollback script can reverse the changes, also as a dry run by default.' });
  }
  blocks.push({
    title: 'Escaping',
    text: 'Every value placed into the script, such as file names, column names and protected accounts, is written as a single-quoted PowerShell literal with quotes doubled, so a crafted value cannot become a command.',
  });
  return blocks;
}

function checklist(ctx: Ctx): ChecklistItem[] {
  const t = templateFor(ctx.cfg.task);
  const s = ctx.cfg.safety;
  return [
    { label: 'Dry run by default (-WhatIf unless -Execute)', on: true, note: 'Always on' },
    { label: 'SupportsShouldProcess around every change', on: true, note: 'Always on' },
    { label: 'Transcript log', on: s.transcript },
    {
      label: 'Before-state rollback snapshot',
      on: t.readOnly ? false : s.rollbackSnapshot,
      note: t.readOnly ? 'Not needed: read-only task' : undefined,
    },
    {
      label: 'Rollback script generated',
      on: t.readOnly ? false : s.rollbackSnapshot,
      note: t.readOnly ? 'Not needed: read-only task' : undefined,
    },
    { label: 'Confirm prompt before each change', on: s.confirmPrompt, note: s.confirmPrompt ? undefined : 'Changes run without asking when -Execute is used' },
    { label: 'Input CSV and required columns validated', on: t.columns.length > 0, note: t.columns.length > 0 ? undefined : 'No input CSV for this task' },
    { label: 'Values escaped as single-quoted literals', on: true, note: 'Always on' },
    { label: 'No credentials stored in the script', on: true, note: 'Always on' },
    ...(t.id === 'PSG-02' ? [{ label: 'Protected accounts skipped', on: ctx.cfg.protectedAccounts.some((p) => p.trim() !== '') }] : []),
    ...(t.id === 'PSG-04' ? [{ label: 'Group members exported before removal', on: true, note: 'Always on' }] : []),
    ...(t.id === 'PSG-05' ? [{ label: 'Group existence checked before adding', on: true, note: 'Always on' }] : []),
  ];
}

export function generateScript(cfg: GeneratorConfig): GeneratedScript {
  const t = templateFor(cfg.task);
  const ctx: Ctx = {
    cfg,
    col: (key) => {
      const v = (cfg.columns[key] ?? '').trim();
      const fallback = defaultColumns(cfg.task, cfg.platform)[key] || key;
      // Only simple identifiers are written into the script, so a crafted column name cannot inject code.
      return /^[A-Za-z_][A-Za-z0-9_]*$/.test(v) ? v : fallback;
    },
    slug: slug(cfg.task),
    readOnly: t.readOnly,
  };
  const warnings: string[] = [];
  for (const c of t.columns) {
    const name = (cfg.columns[c.key] ?? '').trim() || ctx.col(c.key);
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
      warnings.push(`Column name "${name}" contains spaces or symbols, so it was replaced with ${ctx.col(c.key)} in the script. Use a column name with letters, digits and underscores only.`);
    }
  }

  const L: string[] = [];
  L.push('# Generated by the Safe IAM PowerShell Generator (-WhatIf Edition).');
  L.push(`# Task: ${t.id} ${t.name}`);
  L.push(`# Platform: ${platformName(cfg.platform)}`);
  L.push('# Dry run by default: run without -Execute first, review the output, then add -Execute to apply changes.');
  L.push(`[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = '${cfg.safety.confirmPrompt ? 'High' : 'Low'}')]`);
  L.push('param(');
  L.push('    [switch]$Execute   # dry run unless -Execute is passed');
  L.push(')');
  L.push('$WhatIfPreference = -not $Execute');
  L.push("$stamp   = Get-Date -Format 'yyyyMMdd-HHmmss'");
  L.push(t.columns.length === 0 && !cfg.safety.transcript ? "$logDir  = Join-Path $PSScriptRoot 'iam-script-logs'" : "$logDir  = Join-Path $PSScriptRoot 'iam-script-logs'");
  L.push('New-Item -ItemType Directory -Path $logDir -Force | Out-Null');
  if (cfg.safety.transcript) {
    L.push(`Start-Transcript -Path (Join-Path $logDir "${ctx.slug}-$stamp.log") | Out-Null`);
  }
  L.push('if (-not $Execute) { Write-Host "DRY RUN: no changes will be made. Add -Execute to apply changes." }');
  L.push('');
  L.push(...connectBlock(cfg.task, cfg.platform, t.readOnly));
  L.push(...validationBlock(ctx));

  switch (cfg.task) {
    case 'PSG-01':
      L.push(...moverBody(ctx));
      break;
    case 'PSG-02':
      L.push(...leaverBody(ctx));
      break;
    case 'PSG-03':
      L.push(...membershipReportBody(ctx));
      break;
    case 'PSG-04':
      L.push(...decommissionBody(ctx));
      break;
    case 'PSG-05':
      L.push(...grantBody(ctx));
      break;
    case 'PSG-06':
      L.push(...auditExportBody(ctx));
      break;
  }

  if (cfg.safety.transcript) L.push('Stop-Transcript | Out-Null');
  const script = L.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
  const sample = sampleCsvFor(cfg.task, cfg.platform, cfg.columns);
  return {
    script,
    rollbackScript: rollbackScript(ctx),
    sampleCsv: sample.text,
    sampleCsvName: sample.name,
    fileName: `${ctx.slug}-${cfg.platform}.ps1`,
    explanation: explanation(ctx),
    checklist: checklist(ctx),
    warnings,
  };
}

export function demoConfig(): GeneratorConfig {
  return {
    task: 'PSG-01',
    platform: 'ad',
    inputCsv: './movers.csv',
    columns: defaultColumns('PSG-01', 'ad'),
    safety: { ...DEFAULT_SAFETY },
    protectedAccounts: [...DEMO_PROTECTED_ACCOUNTS],
  };
}
