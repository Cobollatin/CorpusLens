# Fails when a PowerShell script in the current folder does not parse. Runs none of them.
$ErrorActionPreference = 'Stop'
$failed = $false
foreach ($file in Get-ChildItem -Recurse -File -Filter '*.ps1') {
    $tokens = $null
    $errors = $null
    [void][Management.Automation.Language.Parser]::ParseFile($file.FullName, [ref]$tokens, [ref]$errors)
    foreach ($problem in $errors) {
        $failed = $true
        Write-Host "$($file.Name):$($problem.Extent.StartLineNumber): $($problem.Message)"
    }
}
if ($failed) { exit 1 }
