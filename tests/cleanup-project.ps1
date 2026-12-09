#Requires -Version 7.2
# Use the real CLI in a small, isolated project under .work. No Pester dependency.
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot
$work = Join-Path $repo '.work'
$dir = Join-Path $work ("cleanup-test-" + [guid]::NewGuid().ToString('N'))
$cli = Join-Path $dir 'tools/cleanup-project.ps1'
function MakeFile($path,$value) {
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))
    [IO.File]::WriteAllText($path,$value)
}
function Expect($condition,$message) { if (!$condition) { throw $message } }
function Reject([scriptblock]$action) {
    try { & $action } catch { Write-Host "Expected refusal: $_"; return }
    throw 'Expected operation to fail'
}
try {
    MakeFile "$dir/android/AndroidManifest.xml" 'org.rivernotes.poker'
    MakeFile "$dir/tests/android-start-emulator.ps1" '-no-snapshot'
    [void][IO.Directory]::CreateDirectory("$dir/tools")
    Copy-Item -LiteralPath "$repo/tools/cleanup-project.ps1" -Destination $cli
    $group = "$dir/reports/ai-quality-v21"
    $blocks = "$group/blocks/0123456789abcdef/1234/6-40"
    $first = "$blocks/0.json.gz"
    $second = "$blocks/1.json.gz"
    MakeFile $first 'block-0'
    MakeFile $second 'block-1'
    $zip = "$group/blocks.zip"
    & $cli -Scope Simulation
    Expect ((Test-Path $first) -and !(Test-Path $zip)) 'Preview wrote to disk'
    MakeFile "$blocks/notes.txt" 'user note'
    Reject { & $cli -Scope Simulation -Apply }
    Expect (Test-Path $first) 'Removed blocks after an unexpected input'
    Remove-Item -LiteralPath "$blocks/notes.txt"
    & $cli -Scope Simulation -Apply
    Expect ((Test-Path $zip) -and !(Test-Path $first)) 'Archive failed'
    $hash = (Get-FileHash $zip).Hash
    & $cli -Scope Simulation -Apply
    Expect ((Get-FileHash $zip).Hash -eq $hash) 'Rerun replaced archive'
    & $cli -RestoreSimulation v21
    Expect (([IO.File]::ReadAllText($first) -eq 'block-0') -and ([IO.File]::ReadAllText($second) -eq 'block-1')) 'Restore mismatch'
    MakeFile $second 'changed'
    Reject { & $cli -RestoreSimulation v21 }
    Reject { & $cli -Scope Simulation -Apply }
    Expect ((Test-Path $first) -and [IO.File]::ReadAllText($second) -eq 'changed') 'Conflict overwritten'
    MakeFile $second 'block-1'
    MakeFile $zip 'damaged'
    Reject { & $cli -Scope Simulation -Apply }
    Expect (Test-Path $first) 'Lost source after corrupt archive'
    Remove-Item -LiteralPath $zip
    $malicious = [IO.Compression.ZipFile]::Open($zip,'Create')
    try {
        [void]$malicious.CreateEntry('blocks/../escaped')
        $w=[IO.StreamWriter]::new($malicious.CreateEntry('manifest.json').Open())
        try { $w.Write('{"version":"v21","sha256":{"../escaped":"bad"}}') } finally { $w.Dispose() }
    } finally { $malicious.Dispose() }
    Reject { & $cli -RestoreSimulation v21 }
    Expect (!(Test-Path "$group/escaped")) 'Untrusted archive escaped blocks/'
    $profile = "$dir/.work/v11-ui/avatar-zxc123"
    MakeFile "$profile/Local State" '{}'
    MakeFile "$profile/Default/config" 'test'
    MakeFile "$profile/personal.txt" 'keep'
    $scratch = "$dir/.work/scenario-storage-xyz123"
    MakeFile "$scratch/isolated.html" '<base href="../../training/">'
    MakeFile "$scratch/profile/Default/config" 'test'
    MakeFile "$scratch/profile/Local State" '{}'
    $avd = "$dir/.work/avd/devices/RiverNotes_Test.avd"
    MakeFile "$avd/config.ini" 'AvdId = RiverNotes_Test'
    MakeFile "$avd/userdata-qemu.img" 'keep'
    MakeFile "$avd/snapshots/default_boot/ram.img" 'cache'
    MakeFile "$dir/.work/battle-db-abc123/store.html" 'unrelated'
    MakeFile "$dir/.work/battle-db-abc123/notes.txt" 'keep'
    & $cli -Scope Avd -Apply
    & $cli -Scope Temporary -Apply
    Expect (!(Test-Path "$avd/snapshots/default_boot/ram.img") -and (Test-Path "$avd/userdata-qemu.img")) 'Wrong AVD selection'
    Expect (Test-Path "$dir/.work/battle-db-abc123/notes.txt") 'Removed unrecognized files'
    Expect (Test-Path "$profile/personal.txt") 'Removed unexpected user document in test profile'
    Expect (!(Test-Path $scratch)) 'Recognized isolated profile was skipped'
    $outside = "$dir/keep"
    MakeFile "$outside/store.html" 'battle/store.js'
    $junction = "$dir/.work/battle-db-abcdef"
    [void](New-Item -ItemType Junction -Path $junction -Target $outside)
    try {
        & $cli -Scope Temporary -Apply
        Expect (Test-Path "$outside/store.html") 'Followed a junction'
    } finally { [IO.Directory]::Delete($junction) }
    Write-Host 'Cleanup CLI tests passed'
} finally {
    $actual = [IO.Path]::GetFullPath($dir)
    if ([IO.Path]::GetDirectoryName($actual) -eq $work -and [IO.Path]::GetFileName($actual) -match '^cleanup-test-[0-9a-f]{32}$' -and (Test-Path -LiteralPath $actual)) {
        Remove-Item -LiteralPath $actual -Recurse -Force
    }
}
