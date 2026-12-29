param(
  [Parameter(Mandatory = $true)]
  [string]$ArtifactPath,
  [string]$SdkRoot = '',
  [string]$JsonOut = ''
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $ArtifactPath)) {
  Write-Error "Artifact not found: $ArtifactPath"
  exit 2
}

$resolvedArtifact = (Resolve-Path -LiteralPath $ArtifactPath).Path
$ext = [IO.Path]::GetExtension($resolvedArtifact).ToLowerInvariant()
if ($ext -ne '.apk' -and $ext -ne '.aab') {
  Write-Error "Unsupported artifact extension '$ext' (expected .apk or .aab)."
  exit 2
}

# Discover Android SDK root
if (-not $SdkRoot) {
  $SdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME }
             elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT }
             else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
}

# Discover latest zipalign (prefer build-tools >= 35)
$zipalign = $null
if (Test-Path (Join-Path $SdkRoot 'build-tools')) {
  $btDirs = Get-ChildItem (Join-Path $SdkRoot 'build-tools') -Directory | Sort-Object Name -Descending
  foreach ($d in $btDirs) {
    $cand = Join-Path $d.FullName 'zipalign.exe'
    if (Test-Path $cand) { $zipalign = $cand; break }
  }
}

# Discover latest llvm-readelf across NDKs (check D:\Android\ndk too if present)
$readelf = $null
$ndkSearchRoots = @((Join-Path $SdkRoot 'ndk'), 'D:\Android\ndk') | Where-Object { Test-Path $_ }
$ndkCandidates = @()
foreach ($nr in $ndkSearchRoots) {
  $ndkCandidates += Get-ChildItem $nr -Directory -ErrorAction SilentlyContinue
}
$ndkCandidates = $ndkCandidates | Sort-Object Name -Descending
foreach ($nd in $ndkCandidates) {
  $cand = Join-Path $nd.FullName 'toolchains\llvm\prebuilt\windows-x86_64\bin\llvm-readelf.exe'
  if (Test-Path $cand) { $readelf = $cand; break }
}

Write-Output "ARTIFACT=$resolvedArtifact"
Write-Output "ARTIFACT_BYTES=$((Get-Item -LiteralPath $resolvedArtifact).Length)"
Write-Output "SDK_ROOT=$SdkRoot"
Write-Output "ZIPALIGN=$(if ($zipalign) { $zipalign } else { 'MISSING' })"
Write-Output "LLVM_READELF=$(if ($readelf) { $readelf } else { 'MISSING' })"

if (-not $readelf) {
  Write-Error 'INCOMPLETE: llvm-readelf.exe not found in Android NDK.'
  exit 3
}

# 1. ZIP alignment check (APK only)
$zipStatus = 'NOT_APPLICABLE_AAB'
$zipExit = 0
if ($ext -eq '.apk') {
  if (-not $zipalign) {
    $zipStatus = 'BLOCKED_MISSING_ZIPALIGN'
    $zipExit = 3
  } else {
    $zOut = & $zipalign -c -P 16 -v 4 $resolvedArtifact 2>&1
    $zipExit = $LASTEXITCODE
    if ($zipExit -eq 0) {
      $zipStatus = 'PASS'
    } else {
      $zipStatus = 'FAIL'
    }
    Write-Output "ZIP_ALIGN_P16=$zipStatus (exit=$zipExit)"
    $zOut | Select-Object -Last 3 | ForEach-Object { Write-Output "  $_" }
  }
} else {
  Write-Output "ZIP_ALIGN_P16=$zipStatus (verify split APKs via bundletool)"
}

# 2. Extract native .so entries to temporary folder (never modifies artifact)
$tempDir = Join-Path ([IO.Path]::GetTempPath()) ("gs-16kb-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tempDir -Force | Out-Null

$results = @()
$passCount = 0
$failCount = 0
$abiStats = @{}

try {
  $extractPattern = if ($ext -eq '.aab') { 'base/lib/*' } else { 'lib/*' }
  tar.exe -xf $resolvedArtifact -C $tempDir $extractPattern 2>$null
  $soFiles = Get-ChildItem $tempDir -Recurse -Filter '*.so' -ErrorAction SilentlyContinue | Sort-Object FullName

  if (-not $soFiles -or $soFiles.Count -eq 0) {
    Write-Error 'INCOMPLETE: No native .so libraries extracted from artifact.'
    exit 4
  }

  Write-Output ''
  Write-Output '| ABI | Library | Min PT_LOAD Align | Mod16KB (p_offset vs p_vaddr) | Status |'
  Write-Output '| --- | --- | --- | --- | --- |'

  foreach ($so in $soFiles) {
    $rel = $so.FullName.Substring($tempDir.Length + 1).Replace('\', '/')
    $parts = $rel.Split('/')
    $abi = if ($parts.Length -ge 2) { $parts[$parts.Length - 2] } else { 'unknown' }
    $libName = $parts[$parts.Length - 1]
    $is64Bit = ($abi -eq 'arm64-v8a' -or $abi -eq 'x86_64')

    $phOut = & $readelf -lW $so.FullName 2>&1
    $loadAligns = @()
    $modOk = $true
    $loadCount = 0

    foreach ($line in $phOut) {
      # Format: LOAD 0x000000 0x0000000000000000 0x0000000000000000 ... R E 0x4000
      if ($line -match '^\s*LOAD\s+(0x[0-9a-fA-F]+)\s+(0x[0-9a-fA-F]+)\s+(0x[0-9a-fA-F]+)\s+.*\s+(0x[0-9a-fA-F]+)\s*$') {
        $loadCount++
        $pOffset = [Convert]::ToInt64($Matches[1], 16)
        $pVaddr  = [Convert]::ToInt64($Matches[2], 16)
        $pAlign  = [Convert]::ToInt64($Matches[4], 16)
        $loadAligns += $pAlign
        if ($is64Bit -and (($pOffset % 16384) -ne ($pVaddr % 16384))) {
          $modOk = $false
        }
      }
    }

    if ($loadCount -eq 0) {
      $status = 'FAIL'
      $minHex = 'NO_LOAD'
      $modLabel = 'ERR'
    } elseif (-not $is64Bit) {
      $minVal = [int64](($loadAligns | Measure-Object -Minimum).Minimum)
      $minHex = '0x' + $minVal.ToString('x')
      $status = 'PASS_32BIT_NA'
      $modLabel = 'N/A (32-bit)'
    } else {
      $minVal = [int64](($loadAligns | Measure-Object -Minimum).Minimum)
      $minHex = '0x' + $minVal.ToString('x')
      $modLabel = if ($modOk) { 'OK' } else { 'MISMATCH' }
      $status = if ($minVal -ge 16384 -and $modOk) { 'PASS' } else { 'FAIL' }
    }

    if ($status -like 'PASS*') { $passCount++ } else { $failCount++ }

    if (-not $abiStats.ContainsKey($abi)) { $abiStats[$abi] = @{ pass = 0; fail = 0; total = 0 } }
    $abiStats[$abi].total++
    if ($status -like 'PASS*') { $abiStats[$abi].pass++ } else { $abiStats[$abi].fail++ }

    Write-Output "| $abi | $libName | $minHex | $modLabel | $status |"
    $results += [pscustomobject]@{
      abi = $abi
      library = $libName
      minLoadAlign = $minHex
      offsetVaddrCompat = $modLabel
      status = $status
    }
  }
} finally {
  if (Test-Path $tempDir) {
    Remove-Item $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}

Write-Output ''
Write-Output "SUMMARY: TOTAL=$($passCount + $failCount) | PASS=$passCount | FAIL=$failCount | ZIP=$zipStatus"
foreach ($k in ($abiStats.Keys | Sort-Object)) {
  $st = $abiStats[$k]
  Write-Output "ABI_SUMMARY: $k => $($st.pass)/$($st.total) PASS ($($st.fail) FAIL)"
}

if ($JsonOut) {
  [pscustomobject]@{
    artifact = $resolvedArtifact
    zipAlignP16 = $zipStatus
    total = $passCount + $failCount
    pass = $passCount
    fail = $failCount
    abiSummary = $abiStats
    libraries = $results
  } | ConvertTo-Json -Depth 5 | Out-File -FilePath $JsonOut -Encoding utf8
  Write-Output "JSON_SAVED=$JsonOut"
}

if ($failCount -gt 0 -or ($ext -eq '.apk' -and $zipStatus -ne 'PASS')) {
  exit 1
}
exit 0
