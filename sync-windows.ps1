param([switch]$Push, [string]$Branch = 'main')

$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath($PSScriptRoot)

function Invoke-ProjectGit {
    param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Arguments)
    $result = & git -C $projectRoot @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Git failed: $($Arguments -join ' ')" }
    return $result
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'Install Git for Windows first.' }
$checkout = (Invoke-ProjectGit rev-parse --show-toplevel).Trim()
if ([IO.Path]::GetFullPath($checkout) -ne $projectRoot) { throw 'Run this script from the UGN-Grandtheftauto checkout.' }
Invoke-ProjectGit check-ref-format --branch $Branch | Out-Null
if ((Invoke-ProjectGit branch --show-current).Trim() -ne $Branch) { throw "Select the $Branch branch before syncing." }
if (Invoke-ProjectGit status --porcelain) { throw 'There are uncommitted files. Review and commit your changes before syncing.' }
$allowedRemotes = @('https://github.com/Universal-Gaming/UGN-Grandtheftauto.git', 'git@github.com:Universal-Gaming/UGN-Grandtheftauto.git')
foreach ($remoteUrl in @((Invoke-ProjectGit remote get-url origin), (Invoke-ProjectGit remote get-url --push origin))) {
    if ($remoteUrl.Trim() -notin $allowedRemotes) { throw 'Origin must point to Universal-Gaming/UGN-Grandtheftauto on GitHub.' }
}
$upstream = (Invoke-ProjectGit rev-parse --abbrev-ref '@{upstream}').Trim()
if ($upstream -ne "origin/$Branch") { throw "The $Branch branch must track origin/$Branch." }
Invoke-ProjectGit fetch origin $Branch
Invoke-ProjectGit merge --ff-only "origin/$Branch"

if ($Push) {
    Push-Location $projectRoot
    try {
        & npm.cmd ci
        if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
        & npm.cmd run check
        if ($LASTEXITCODE -ne 0) { throw 'Source checks failed.' }
        & node tools/check-assets.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Asset checks failed.' }
        & npm.cmd audit --audit-level=high
        if ($LASTEXITCODE -ne 0) { throw 'Security audit failed.' }
        & node tools/build-public.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Public build failed.' }
        & node test/original.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Browser regression tests failed. Install Chromium using npx playwright-core install chromium if needed.' }
        Invoke-ProjectGit push origin "HEAD:$Branch"
    }
    finally { Pop-Location }
}

$localHead = (Invoke-ProjectGit rev-parse HEAD).Trim()
$remoteHead = ((Invoke-ProjectGit ls-remote origin "refs/heads/$Branch") -split '\s+')[0]
if ($localHead -eq $remoteHead) { Write-Host "Windows and GitHub match at $localHead" }
else { Write-Host "Windows is at $localHead and GitHub is at $remoteHead. Inspect git status before syncing again or pushing reviewed local commits with -Push." }
