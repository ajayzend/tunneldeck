param(
	[switch]$InstallWails
)

$ErrorActionPreference = 'Stop'

$projectDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
& (Join-Path $projectDir 'run.ps1') @PSBoundParameters
exit $LASTEXITCODE
