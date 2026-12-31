# One-way PDF copier for an approved Google Drive for desktop folder.
# This does not install a service, configure an account, delete source files,
# mirror deletions or send credentials. Run only after verifying the destination.
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string] $Source,
  [Parameter(Mandatory=$true)][string] $Destination,
  [switch] $WhatIf
)
$ErrorActionPreference = 'Stop'
$src = (Get-Item -LiteralPath $Source).FullName.TrimEnd('\')
$dst = (Get-Item -LiteralPath $Destination).FullName.TrimEnd('\')
if (!(Test-Path -LiteralPath $src -PathType Container) -or !(Test-Path -LiteralPath $dst -PathType Container)) { throw 'Both folders must already exist.' }
if ($src.Equals($dst,[StringComparison]::OrdinalIgnoreCase) -or $src.StartsWith($dst+'\',[StringComparison]::OrdinalIgnoreCase) -or $dst.StartsWith($src+'\',[StringComparison]::OrdinalIgnoreCase)) { throw 'The source and destination must be independent folders.' }
$marker = Join-Path $dst '.cmm-archive-target.txt'
if (!(Test-Path -LiteralPath $marker -PathType Leaf) -or (Get-Content -LiteralPath $marker -Raw).Trim() -ne 'CMM-REPORT-ARCHIVE-APPROVED-V1') {throw 'The destination has not been verified and marked as the approved archive folder.'}
$mutex = New-Object System.Threading.Mutex($false,'Local\CMM-Report-Archive-Copy')
$owned=$false
try {
  try { $owned=$mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $owned=$true }
  if (!$owned) { Write-Output 'Another synchronization is in progress.'; exit 0 }
  $queue=New-Object 'System.Collections.Generic.Queue[string]'
  $queue.Enqueue($src)
  $copied=0; $unchanged=0; $pending=0; $failed=0
  while ($queue.Count -gt 0) {
    $folder=$queue.Dequeue()
    try { $entries=Get-ChildItem -LiteralPath $folder -Force -ErrorAction Stop } catch { $failed++; Write-Warning 'A source folder could not be scanned.'; continue }
    foreach($entry in $entries) {
      if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
      if ($entry.PSIsContainer) { $queue.Enqueue($entry.FullName); continue }
      if ($entry.Extension -ine '.pdf') { continue }
      $tmp=$null
      try {
        if ($entry.Length -lt 5 -or $entry.LastWriteTimeUtc -gt [DateTime]::UtcNow.AddSeconds(-60)) { $pending++; continue }
        $rel=$entry.FullName.Substring($src.Length+1)
        $target=Join-Path $dst $rel
        $parent=[IO.Path]::GetDirectoryName($target)
        if (Test-Path -LiteralPath $target -PathType Leaf) {
          $old=Get-Item -LiteralPath $target
          if ($old.Length -eq $entry.Length -and [math]::Abs(($old.LastWriteTimeUtc-$entry.LastWriteTimeUtc).TotalSeconds) -lt 2) { $unchanged++; continue }
        }
        if ($WhatIf) { $copied++; continue }
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
        $tmp=Join-Path $parent ('.cmm-'+[guid]::NewGuid().ToString('N')+'.part')
        Copy-Item -LiteralPath $entry.FullName -Destination $tmp -ErrorAction Stop
        $after=Get-Item -LiteralPath $entry.FullName
        $tempFile=Get-Item -LiteralPath $tmp
        if ($after.Length -ne $entry.Length -or $after.LastWriteTimeUtc -ne $entry.LastWriteTimeUtc -or $tempFile.Length -ne $entry.Length) { $pending++; continue }
        # Only a complete, stable copy receives a .pdf extension.
        # A temporary file is in the same directory to avoid cross-volume moves.
        $stream=[IO.File]::OpenRead($tmp)
        try { $header=New-Object byte[] 5; $n=$stream.Read($header,0,5) } finally { $stream.Dispose() }
        if ($n -ne 5 -or [Text.Encoding]::ASCII.GetString($header) -ne '%PDF-') { $failed++; continue }
        $tempFile.LastWriteTimeUtc=$entry.LastWriteTimeUtc
        try {
          Move-Item -LiteralPath $tmp -Destination $target -Force -ErrorAction Stop
        } catch {
          # Some virtual Drive mounts do not support replacement by rename.
          # The stable, validated staging copy remains available for replacement.
          if (!(Test-Path -LiteralPath $tmp -PathType Leaf) -or !(Test-Path -LiteralPath $target -PathType Leaf)) { throw }
          Copy-Item -LiteralPath $tmp -Destination $target -Force -ErrorAction Stop
          (Get-Item -LiteralPath $target).LastWriteTimeUtc=$entry.LastWriteTimeUtc
          if ((Get-Item -LiteralPath $target).Length -ne $entry.Length) { throw 'Destination copy length mismatch.' }
          Remove-Item -LiteralPath $tmp -Force -ErrorAction Stop
        }
        $tmp=$null; $copied++
      } catch { $failed++; Write-Warning 'A PDF could not be copied; it will be retried on the next run.' }
      finally { if ($tmp -and (Test-Path -LiteralPath $tmp -PathType Leaf)) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue } }
    }
  }
  [pscustomobject]@{ Mode=if($WhatIf){'Dry run'}else{'Copy'}; CopyRequiredOrCompleted=$copied; Unchanged=$unchanged; Pending=$pending; Failed=$failed } | Format-List
  if($failed){exit 1}
} finally { if($owned){$mutex.ReleaseMutex()};$mutex.Dispose() }
