#Requires -Version 7.2
[CmdletBinding(DefaultParameterSetName='Clean')]
param(
    [Parameter(ParameterSetName='Clean')][switch]$Apply,
    [Parameter(ParameterSetName='Clean')][ValidateSet('All','Simulation','Avd','Downloads','Temporary')]
    [string]$Scope='All',
    [Parameter(Mandatory,ParameterSetName='Restore')][ValidateSet('v2','v21')][string]$RestoreSimulation
)
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath((Split-Path $PSScriptRoot))
$prefix=$root + [IO.Path]::DirectorySeparatorChar
$work=Join-Path $root '.work'
$stats=@{Files=0;Bytes=0L;Skipped=0}
$readOnly=!$Apply -and !$RestoreSimulation
function Skip($message) { $stats.Skipped++; Write-Warning "Skipped: $message" }
function Relative($path) { [IO.Path]::GetRelativePath($root,$path).Replace('\','/') }

# Reject redirection through any parent, even when the final file is absent.
function Assert-Local($path) {
    $p=[IO.Path]::GetFullPath($path)
    if (!$p.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) { throw "Outside project: $p" }
    while ($p -ne $root) {
        $item=Get-Item -Force -LiteralPath $p -ErrorAction SilentlyContinue
        if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Link: $p" }
        if ($item -is [IO.DirectoryInfo] -and (Test-Path -LiteralPath "$p/.git")) { throw "Nested repository: $p" }
        $p=[IO.Path]::GetDirectoryName($p)
    }
}
function Snapshot {
    $opt=[IO.EnumerationOptions]::new()
    $opt.AttributesToSkip=[IO.FileAttributes]::ReparsePoint
    $opt.IgnoreInaccessible=$true
    $opt.RecurseSubdirectories=$true
    $count=0; $bytes=0L
    foreach ($f in ([IO.DirectoryInfo]$root).EnumerateFiles('*',$opt)) { $count++; $bytes+=$f.Length }
    [pscustomobject]@{Files=$count;Bytes=$bytes}
}
function Test-Busy($kind) {
    if ($readOnly) { return $false }
    # A sandbox without access to the process table must fail closed.
    $processes=Get-CimInstance Win32_Process -Filter "Name like 'qemu%' OR Name='emulator.exe' OR Name='node.exe' OR Name='chrome.exe' OR Name='msedge.exe' OR Name='firefox.exe' OR Name='python.exe'" -ErrorAction Stop
    foreach ($p in $processes) {
        if ($kind -in 'Avd','Downloads' -and $p.Name -match '^(qemu|emulator)') {return $true}
        if ($kind -eq 'Simulation' -and $p.Name -eq 'node.exe' -and $p.CommandLine -match 'simulate-ai-population|audit-pairs|verify-risk|decision-attribution|probe-value-lines') {return $true}
        if ($kind -eq 'Temporary' -and $p.CommandLine -match 'battle-db-|ui-v2-resume-|scenario-storage-|v11-upgrade-|v11-ui[\\/]avatar-|battle-session\.test|v11-avatar-browser|scenario-storage-browser|ui-v2-training-resume|tests[\\/]\*\.test') {return $true}
        if ($kind -eq 'Downloads' -and $p.CommandLine -match 'get-tools|install_build_tools|playstore-v7|build_android') {return $true}
    }
    return $false
}
function Get-Tree([IO.DirectoryInfo]$dir) {
    foreach ($item in $dir.EnumerateFileSystemInfos()) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint -or $item.Name -eq '.git') {throw "Protected: $($item.FullName)"}
        if ($item -is [IO.DirectoryInfo]) { Get-Tree $item } else { $item }
    }
}
function Hash-Stream($stream) {
    try { [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream)) }
    finally { $stream.Dispose() }
}
function Record($label,$count,$bytes) {
    $stats.Files+=$count; $stats.Bytes+=$bytes
    Write-Host ("{0,7} files {1,14:N0} bytes  {2}" -f $count,$bytes,$label)
}
function Remove-Cache([IO.FileSystemInfo]$item) {
    $path=$item.FullName
    Assert-Local $path
    if ($item -is [IO.DirectoryInfo]) {
        $files=@(Get-Tree $item)
        foreach ($special in $files.Where({$_.Name -match '\.(keystore|jks|pfx|pem|key|kdbx|apk|zip|ps1|cjs|py|md|pdf|docx?|xlsx?|txt)$'})) {
            $name=[IO.Path]::GetRelativePath($path,$special.FullName).Replace('\','/')
            if ($name -notin 'site/assets/brand/README.md','site/battle/assets/avatars/README.md' -or
                (Hash-Stream $special.OpenRead()) -ne (Hash-Stream ([IO.File]::OpenRead("$root/$($name.Substring(5))")))) {
                throw "Non-profile file: $special"
            }
        }
    } else { $files=@($item) }
    $size=0L
    foreach ($f in $files) {
        if ($tracked.Contains((Relative $f.FullName))) {throw "Tracked: $($f.FullName)"}
        $size+=$f.Length
    }
    if ($Apply) {
        # Open all files once before changing anything in this profile. An active
        # Chromium profile has locked files even if the browser was just launched.
        foreach ($f in $files) { [IO.File]::Open($f.FullName,'Open','Read','None').Dispose() }
        Assert-Local $path
        if ($item -is [IO.DirectoryInfo]) {
            foreach ($f in $files) { [IO.File]::Delete($f.FullName) }
            Remove-Empty $item
        } else { [IO.File]::Delete($path) }
    }
    Record (Relative $path) $files.Count $size
}
function Remove-Empty([IO.DirectoryInfo]$dir) {
    foreach ($d in $dir.EnumerateDirectories()) {
        if ($d.Attributes -band [IO.FileAttributes]::ReparsePoint -or $d.Name -eq '.git') {throw "Protected: $d"}
        Remove-Empty $d
    }
    $dir.Delete($false)
}

# Both versions use the same relative paths below blocks/. The manifest is
# embedded so that a single completed ZIP can always be restored on its own.
$blockPattern='^[a-f0-9]{16}/[0-9]+/(6|9)-(18|40|100|160)/[0-9]+\.json\.gz$'
function New-BlocksZip($path,$files,$base,$version) {
    $zip=[IO.Compression.ZipFile]::Open($path,'Create')
    try {
        $index=[ordered]@{}
        foreach ($file in $files) {
            $key=[IO.Path]::GetRelativePath($base,$file.FullName).Replace('\','/')
            $data=[IO.File]::ReadAllBytes($file.FullName)
            $index[$key]=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($data))
            $stream=$zip.CreateEntry("blocks/$key",[IO.Compression.CompressionLevel]::NoCompression).Open()
            try { $stream.Write($data,0,$data.Length) } finally { $stream.Dispose() }
        }
        $writer=[IO.StreamWriter]::new($zip.CreateEntry('manifest.json').Open())
        try { $writer.Write((@{version=$version;sha256=$index} | ConvertTo-Json -Depth 4 -Compress)) }
        finally { $writer.Dispose() }
    } finally { $zip.Dispose() }
}
function Read-BlocksZip($path,$version,$base,[switch]$Restore) {
    $zip=[IO.Compression.ZipFile]::OpenRead($path)
    try {
        $reader=[IO.StreamReader]::new($zip.GetEntry('manifest.json').Open())
        try { $manifest=$reader.ReadToEnd() | ConvertFrom-Json -AsHashtable } finally { $reader.Dispose() }
        $index=$manifest.sha256
        if ($manifest.version -ne $version -or !$index.Count -or $index.Count+1 -ne $zip.Entries.Count) {throw "Invalid manifest: $path"}
        $seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
        $parents=[Collections.Generic.HashSet[string]]::new()
        $missing=[Collections.Generic.List[string]]::new()
        foreach ($entry in $zip.Entries) {
            if ($entry.FullName -ceq 'manifest.json') {continue}
            $key=$entry.FullName -creplace '^blocks/',''
            if ($entry.FullName -cne "blocks/$key" -or $key -cnotmatch $blockPattern -or !$seen.Add($key)) {throw "Invalid or duplicate ZIP path: $key"}
            if ((Hash-Stream $entry.Open()) -ne $index[$key]) {throw "Archive hash mismatch: $key"}
            if ($Restore) {
                $dest=[IO.Path]::GetFullPath("$base/$key")
                $parent=[IO.Path]::GetDirectoryName($dest)
                if ($parents.Add($parent)) { Assert-Local $parent }
                if ([IO.File]::Exists($dest)) {
                    $f=[IO.FileInfo]::new($dest)
                    if ($f.Attributes -band [IO.FileAttributes]::ReparsePoint -or (Hash-Stream $f.OpenRead()) -ne $index[$key]) {throw "Restore conflict: $dest"}
                } else { $missing.Add($key) }
            }
        }
        if ($seen.Count -ne $index.Count) {throw 'Manifest entry count mismatch'}
        if ($Restore) {
            foreach ($key in $missing) {
                $dest=[IO.Path]::GetFullPath("$base/$key")
                [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
                [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry("blocks/$key"),$dest,$false)
                if ((Hash-Stream ([IO.File]::OpenRead($dest))) -ne $index[$key]) {throw "Restore verification failed: $key"}
            }
            Write-Host "$version restored $($missing.Count), verified $($index.Count)"
        }
        return $index
    } finally { $zip.Dispose() }
}
function Simulation($version) {
    $parent="$root/reports/ai-quality-$version"
    $base="$parent/blocks"
    $archive="$base.zip"
    Assert-Local $base
    Assert-Local $archive
    if ($RestoreSimulation) { $null=Read-BlocksZip $archive $version $base -Restore; return }
    if (![IO.Directory]::Exists($base)) {
        if ([IO.File]::Exists($archive)) { Write-Host "$version already archived" }
        return
    }
    $files=@(Get-Tree ([IO.DirectoryInfo]$base))
    if (!$files.Count) {return}
    $size=0L
    foreach ($f in $files) {
        $key=[IO.Path]::GetRelativePath($base,$f.FullName).Replace('\','/')
        if ($key -cnotmatch $blockPattern -or $tracked.Contains((Relative $f.FullName))) {throw "Unexpected block: $key"}
        $size+=$f.Length
    }
    $created=0L
    if ($Apply) {
        $new=![IO.File]::Exists($archive)
        $candidate=if ($new) { "$archive.$([guid]::NewGuid().ToString('N')).tmp" } else { $archive }
        try {
            if ($new) { New-BlocksZip $candidate $files $base $version }
            $index=Read-BlocksZip $candidate $version $base
            if ($new -and $index.Count -ne $files.Count) {throw 'Incomplete archive'}
            # Existing archives are immutable. A partial restore may be removed
            # only when every source file matches its archived counterpart.
            foreach ($f in $files) {
                $key=[IO.Path]::GetRelativePath($base,$f.FullName).Replace('\','/')
                if ((Hash-Stream $f.OpenRead()) -ne $index[$key]) {throw "Source differs from archive: $key"}
            }
            if ($new) {
                [IO.File]::Move($candidate,$archive)
                $created=([IO.FileInfo]$archive).Length
            }
            if (Test-Busy 'Simulation') {throw 'Simulation started during verification'}
            Assert-Local $base
            $again=@(Get-Tree ([IO.DirectoryInfo]$base))
            if ($again.Count -ne $files.Count) {throw 'Block tree changed'}
            foreach ($f in $files) {
                $stamp=$f.LastWriteTimeUtc; $bytes=$f.Length; $f.Refresh()
                if (!$f.Exists -or $stamp -ne $f.LastWriteTimeUtc -or $bytes -ne $f.Length) {throw "Block changed: $f"}
            }
            foreach ($f in $files) { [IO.File]::Delete($f.FullName) }
            Remove-Empty ([IO.DirectoryInfo]$base)
            Write-Host "$version verified $($index.Count) entries, ZIP SHA-256 $((Get-FileHash -LiteralPath $archive).Hash)"
        } finally {
            if ($new -and [IO.File]::Exists($candidate)) { [IO.File]::Delete($candidate) }
        }
    }
    Record "archive $version ($size source bytes)" $files.Count $(if ($readOnly -and ![IO.File]::Exists($archive)){0L}else{$size-$created})
}

function Avd {
    if (!(Get-Content -LiteralPath "$root/tests/android-start-emulator.ps1" -Raw).Contains('-no-snapshot')) {throw 'Launcher may use snapshots'}
    $dir="$work/avd/devices"
    Assert-Local $dir
    if (!(Test-Path -LiteralPath $dir)) {return}
    foreach ($d in ([IO.DirectoryInfo]$dir).EnumerateDirectories('RiverNotes_*.avd')) {
        if ($d.Name -notmatch '^RiverNotes_[A-Za-z0-9_]+\.avd$') {continue}
        $ram="$($d.FullName)/snapshots/default_boot/ram.img"
        try {
            Assert-Local $ram
            if (![IO.File]::Exists($ram)) {continue}
            $config="$($d.FullName)/config.ini"
            Assert-Local $config
            $id=[regex]::Escape([IO.Path]::GetFileNameWithoutExtension($d.Name))
            if ((Get-Content -LiteralPath $config -Raw) -notmatch "(?m)^AvdId\s*=\s*$id\s*$" -or
                @((Get-Tree ([IO.DirectoryInfo]"$($d.FullName)/snapshots"))).Count -ne 1) {Skip "Check snapshots or ID: $d"; continue}
            Remove-Cache ([IO.FileInfo]$ram)
        } catch {Skip $_}
    }
    $avd="$work/avd"
    foreach ($f in ([IO.DirectoryInfo]$avd).EnumerateFiles('emulator-*.log')) {
        if ($f.Name -match '^emulator-\d{8}-\d{6}\.(stdout|stderr)\.log$') {try {Remove-Cache $f} catch {Skip $_}}
    }
    foreach ($file in 'test-android-window-wrap.err','test-android-window-wrap.log','netsimd/netsim_stderr.log','netsimd/netsim_stdout.log','netsimd/netsim_session_stats.json') {
        $p="$avd/tmp/$file"
        if ([IO.File]::Exists($p)) {try {Remove-Cache ([IO.FileInfo]$p)} catch {Skip $_}}
    }
    $probe="$avd/dll-probe"
    Assert-Local $probe
    if ([IO.Directory]::Exists($probe)) {
        foreach ($f in ([IO.DirectoryInfo]$probe).EnumerateFiles()) {
            if ($f.Extension -ne '.dll' -and $f.Name -ne 'qemu-system-x86_64-headless.exe') {continue}
            $copy="$work/toolchain/android-sdk/emulator/qemu/windows-x86_64/$($f.Name)"
            try {
                Assert-Local $copy
                Assert-Local $f.FullName
                if ([IO.File]::Exists($copy) -and (Hash-Stream $f.OpenRead()) -eq (Hash-Stream ([IO.File]::OpenRead($copy)))) {Remove-Cache $f}
                else {Skip "No identical SDK copy: $f"}
            } catch {Skip $_}
        }
    }
}
function Downloads {
    $sdk='toolchain/android-sdk'
    $images="$sdk/system-images/android-35"
    $packages=@(
        @('avd/download/emulator-windows_x64-16740729.zip','emulator/emulator.exe',"$sdk/emulator/emulator.exe"),
        @('avd/download/platform-tools_r37.0.1-win.zip','platform-tools/adb.exe',"$sdk/platform-tools/adb.exe"),
        @('avd/download/x86_64-35_r02.zip','x86_64/system.img',"$images/default/x86_64/system.img"),
        @('build/build-tools_r35_windows.zip','android-15/aapt2.exe',"$sdk/build-tools/35.0.0/aapt2.exe"),
        @('build/platform-35_r02.zip','android-35/android.jar',"$sdk/platforms/android-35/android.jar"),
        @('toolchain/corretto-17.zip','jdk17.0.21_1/bin/javac.exe','toolchain/jdk17.0.21_1/bin/javac.exe'),
        @('emulator35/emulator-windows_x64-13610412.zip','emulator/emulator.exe','emulator35/emulator/emulator.exe'),
        @('v7-playstore-api35-x86_64.zip','x86_64/system.img',"$images/google_apis_playstore/x86_64/system.img")
    )
    foreach ($m in $packages) {
        $path="$work/$($m[0])"; $installed="$work/$($m[2])"
        if (![IO.File]::Exists($path)) {continue}
        try {
            Assert-Local $path; Assert-Local $installed
            $zip=[IO.Compression.ZipFile]::OpenRead($path)
            try {
                $entry=$zip.GetEntry($m[1])
                if (!$entry -or ![IO.File]::Exists($installed) -or $entry.Length -ne ([IO.FileInfo]$installed).Length) {throw "Missing or different component: $installed"}
                if ($Apply -and (Hash-Stream $entry.Open()) -ne (Hash-Stream ([IO.File]::OpenRead($installed)))) {throw "Different component: $installed"}
            } finally { $zip.Dispose() }
            if ($m[0] -like 'v7-playstore-*') {
                foreach ($name in 'v7-playstore-parts','v7-playstore-slices') {
                    $p="$work/$name"
                    Assert-Local $p
                    if ([IO.Directory]::Exists($p)) {
                        foreach ($f in ([IO.DirectoryInfo]$p).EnumerateFiles()) {
                            if ($f.Name -match '^(\d{2}|\d{10})\.(headers|bin)$|^jobs\.conf$') {Remove-Cache $f}
                        }
                    }
                }
                foreach ($f in ([IO.DirectoryInfo]$work).EnumerateFiles('v7-playstore-*')) {
                    if ($f.Name -match '^v7-playstore-((range-test|range16|proxy)\.bin|(gvt1|proxy|range|range16|unique)-headers\.txt)$') {Remove-Cache $f}
                }
            }
            Remove-Cache ([IO.FileInfo]$path)
        } catch {Skip $_}
    }
}
function Test-Profile([IO.DirectoryInfo]$dir) {
    # Unknown top-level documents may have been added manually. Never sweep them.
    Assert-Local $dir.FullName
    $names=@($dir.EnumerateFileSystemInfos() | ForEach-Object Name)
    $known=@('Ad Blocking','Breadcrumbs','component_crx_cache','Crashpad','CrashpadMetrics-active.pma',
        'CrashpadMetrics.pma','Default','EdgeOptimizationGuideModelsManifest','extensions_crx_cache',
        'FirstLaunchAfterInstallation','GPUPersistentCache','Last Browser','Last Version','Local State',
        'Nurturing','OptimizationGuideModelsManifest','Safe Browsing','ShaderCache','SmartScreen',
        'Variations','VariationsRuntimeSeedV2','VariationsSafeSeedV2','VariationsSeedV2')
    'Default' -in $names -and 'Local State' -in $names -and !$names.Where({$_ -notin $known},'First').Count
}
function Temporary {
    foreach ($parent in $work,"$work/v11-ui") {
        Assert-Local $parent
        if (![IO.Directory]::Exists($parent)) {continue}
        foreach ($d in ([IO.DirectoryInfo]$parent).EnumerateDirectories()) {
            try {
                if ($parent -eq $work) {
                    if ($d.Name -notmatch '^((scenario-storage|ui-v2-resume|battle-db)-[a-z0-9]{6}|v11-upgrade-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$') {continue}
                } elseif ($d.Name -notmatch '^avatar-[a-z0-9]{6}$') {continue}
                Assert-Local $d.FullName
                $items=@($d.EnumerateFileSystemInfos())
                $valid=switch -Regex ($d.Name) {
                    '^battle-db-' { $items.Count -eq 1 -and $items[0].Name -eq 'store.html' -and !($items[0].Attributes -band [IO.FileAttributes]::ReparsePoint) -and (Get-Content -LiteralPath $items[0].FullName -Raw).Contains('battle/store.js') }
                    '^scenario-storage-' { $items.Count -eq 2 -and 'isolated.html' -in $items.Name -and 'profile' -in $items.Name -and (Test-Profile $d.GetDirectories('profile')[0]) }
                    '^v11-upgrade-' { $items.Count -eq 2 -and 'profile' -in $items.Name -and 'site' -in $items.Name -and (Test-Profile $d.GetDirectories('profile')[0]) }
                    default { Test-Profile $d }
                }
                if (!$valid) { Skip "Unknown profile: $d"; continue }
                Remove-Cache $d
            } catch {Skip $_}
        }
    }
    $cache="$root/tools/__pycache__"
    Assert-Local $cache
    if ([IO.Directory]::Exists($cache)) {
        foreach ($f in ([IO.DirectoryInfo]$cache).EnumerateFiles('*.pyc')) {
            if ($f.Name -match '^[a-z_]+\.cpython-\d+\.pyc$') {try {Remove-Cache $f} catch {Skip $_}}
        }
    }
}

if (([IO.DirectoryInfo]$root).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Project root is a link'}
Assert-Local "$root/android/AndroidManifest.xml"
if (!(Get-Content -LiteralPath "$root/android/AndroidManifest.xml" -Raw).Contains('org.rivernotes.poker')) {throw 'Unexpected project root'}
$tracked=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$paths=git -C $root -c core.quotepath=false ls-files -- .work tools/__pycache__ reports/ai-quality-v2/blocks reports/ai-quality-v21/blocks
if ($LASTEXITCODE) {throw 'Cannot check tracked files'}
foreach ($path in $paths) { [void]$tracked.Add($path) }
$before=Snapshot
Write-Host "Readable project before: $($before.Files) files, $($before.Bytes) bytes"
if ($readOnly) {Write-Host 'PREVIEW ONLY. Installation hashes and active processes will be checked on -Apply.'}
if ($RestoreSimulation) {
    if (Test-Busy 'Simulation') {throw 'Active simulation'}
    Simulation $RestoreSimulation
} else {
    foreach ($kind in 'Simulation','Avd','Downloads','Temporary') {
        if ($Scope -notin 'All',$kind) {continue}
        if (Test-Busy $kind) {Skip "Active processes: $kind"; continue}
        if ($kind -eq 'Simulation') { Simulation v2; Simulation v21 }
        else { & $kind }
    }
}
if (!$readOnly) {
    $after=Snapshot
    Write-Host "Readable project after: $($after.Files) files, $($after.Bytes) bytes. Net reduction: $($before.Bytes-$after.Bytes) bytes"
}
Write-Host "Selected: $($stats.Files) files, estimated reduction $($stats.Bytes) bytes. Skipped: $($stats.Skipped)"
