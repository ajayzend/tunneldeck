$ErrorActionPreference = 'Continue'

$projectDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$commands = @('go', 'node', 'npm', 'aws', 'session-manager-plugin', 'wails')
$hasProblems = $false

$knownPaths = @(
	'C:\Program Files\Amazon\AWSCLIV2',
	'C:\Program Files\Amazon\SessionManagerPlugin\bin',
	'C:\Program Files\Go\bin',
	"$env:USERPROFILE\go\bin"
)
foreach ($directory in $knownPaths) {
	if ((Test-Path $directory) -and (($env:Path -split ';') -notcontains $directory)) {
		$env:Path = "$directory;$env:Path"
	}
}

Write-Host 'TunnelDeck doctor'
foreach ($name in $commands) {
	$command = Get-Command $name -ErrorAction SilentlyContinue
	if ($command) {
		Write-Host ("[OK]      {0}: {1}" -f $name, $command.Source)
	}
	else {
		Write-Host ("[MISSING] {0}" -f $name)
		$hasProblems = $true
	}
}

$configPath = Join-Path $projectDir 'config.yaml'
if (Test-Path $configPath) {
	Write-Host ("[OK]      config: {0}" -f $configPath)
}
else {
	Write-Host '[INFO]    config.yaml will be created automatically on first launch.'
}

if ($hasProblems) {
	Write-Host '[ACTION]  Run .\run.ps1 for setup guidance and automatic Wails installation.'
	exit 1
}

Write-Host '[READY]   TunnelDeck development prerequisites are available.'
