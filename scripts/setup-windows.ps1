param(
	[switch]$InstallWails
)

$ErrorActionPreference = 'Stop'

function Write-Status([string]$Label, [string]$Message) {
	Write-Host ("[{0}] {1}" -f $Label, $Message)
}

function Test-Command([string]$Name) {
	return [bool](Get-Command $Name -ErrorAction SilentlyContinue)
}

function Get-CommandPath([string]$Name) {
	$cmd = Get-Command $Name -ErrorAction SilentlyContinue
	if ($null -eq $cmd) { return $null }
	return $cmd.Source
}

function Add-ToSessionPath([string]$Directory) {
	if ([string]::IsNullOrWhiteSpace($Directory)) {
		return
	}
	$segments = $env:Path -split ';'
	if ($segments -notcontains $Directory) {
		$env:Path = "$Directory;$env:Path"
	}
}

Write-Host "TunnelDeck Windows setup check"
Write-Host ""

$pathDirectories = @(
	'C:\Program Files\Amazon\AWSCLIV2',
	'C:\Program Files\Amazon\SessionManagerPlugin\bin',
	'C:\Program Files\Go\bin',
	"$env:USERPROFILE\go\bin"
)

foreach ($dir in $pathDirectories) {
	if (Test-Path $dir) {
		Add-ToSessionPath $dir
	}
}

$checks = @(
	@{ Name = 'go'; Friendly = 'Go'; Required = $true },
	@{ Name = 'node'; Friendly = 'Node.js'; Required = $true },
	@{ Name = 'npm'; Friendly = 'npm'; Required = $true },
	@{ Name = 'aws'; Friendly = 'AWS CLI'; Required = $false },
	@{ Name = 'session-manager-plugin'; Friendly = 'Session Manager Plugin'; Required = $false },
	@{ Name = 'wails'; Friendly = 'Wails CLI'; Required = $true }
)

$missingRequired = @()
foreach ($check in $checks) {
	$path = Get-CommandPath $check.Name
	if ($path) {
		Write-Status 'OK' ("{0}: {1}" -f $check.Friendly, $path)
	}
	else {
		$label = if ($check.Required) { 'MISSING' } else { 'WARN' }
		Write-Status $label ("{0} is not on PATH" -f $check.Friendly)
		if ($check.Required) {
			$missingRequired += $check.Friendly
		}
		switch ($check.Name) {
			'go' {
				Write-Host '  Install Go with winget: winget install --id GoLang.Go -e'
			}
			'node' {
				Write-Host '  Install Node.js, then reopen PowerShell so PATH refreshes.'
			}
			'npm' {
				Write-Host '  If npm exists but npm.ps1 is blocked, use npm.cmd or run Set-ExecutionPolicy RemoteSigned -Scope CurrentUser.'
			}
			'aws' {
				Write-Host '  Install AWS CLI v2 and make sure aws.exe is on PATH.'
			}
			'session-manager-plugin' {
				Write-Host '  Install the AWS Session Manager Plugin and add it to PATH.'
			}
			'wails' {
				Write-Host '  Install Wails after Go: go install github.com/wailsapp/wails/v2/cmd/wails@latest'
			}
		}
	}
}

Write-Host ""

$goPath = Get-CommandPath 'go'
if ($goPath) {
	try {
		$goVersion = & $goPath version
		Write-Status 'INFO' $goVersion
	}
	catch {
		Write-Status 'WARN' 'Could not query Go version.'
	}
}

$nodePath = Get-CommandPath 'node'
if ($nodePath) {
	try {
		$nodeVersion = & $nodePath --version
		Write-Status 'INFO' ("Node.js {0}" -f $nodeVersion)
	}
	catch {
		Write-Status 'WARN' 'Could not query Node.js version.'
	}
}

$npmCmd = Get-Command 'npm.cmd' -ErrorAction SilentlyContinue
if ($npmCmd) {
	Write-Status 'TIP' "Use npm.cmd in PowerShell to avoid execution-policy issues."
}

$wailsPath = Get-CommandPath 'wails'
if (-not $wailsPath -and $InstallWails -and $goPath) {
	Write-Host ""
	Write-Status 'INSTALL' 'Installing Wails CLI...'
	& $goPath install github.com/wailsapp/wails/v2/cmd/wails@latest
	$wailsPath = Get-CommandPath 'wails'
	if ($wailsPath) {
		$missingRequired = @($missingRequired | Where-Object { $_ -ne 'Wails CLI' })
	}
}

if ($wailsPath) {
	Write-Status 'OK' ("Wails CLI: {0}" -f $wailsPath)
}

if ($missingRequired.Count -gt 0) {
	Write-Host ""
	throw ("Cannot start TunnelDeck. Install the missing tools: {0}" -f ($missingRequired -join ', '))
}

Write-Host ""
Write-Status 'READY' 'From tools/tunneldeck, launch the app with:'
Write-Host '  make ui-dev'
