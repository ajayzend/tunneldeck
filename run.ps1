param(
	[switch]$InstallWails = $true
)

$ErrorActionPreference = 'Stop'
$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Push-Location $projectDir
try {
	. (Join-Path $projectDir 'scripts\setup-windows.ps1') -InstallWails:$InstallWails
	& wails dev
	exit $LASTEXITCODE
}
finally {
	Pop-Location
}
