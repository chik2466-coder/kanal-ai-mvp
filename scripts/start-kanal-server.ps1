param(
    [switch]$ValidateOnly
)

$ErrorActionPreference = 'Stop'
$loadedFromFile = $false
$exitCode = 0

try {
    if ([string]::IsNullOrWhiteSpace($env:DEEPSEEK_API_KEY)) {
        $desktop = [Environment]::GetFolderPath('Desktop')
        # Keep this Windows PowerShell 5.1 compatible without relying on the
        # script file's Unicode/BOM interpretation: U+0434 U+043F U+0441.
        $secretFileName = [string]([char]0x0434) + [char]0x043F + [char]0x0441 + '.txt'
        $secretPath = Join-Path $desktop $secretFileName
        if (-not (Test-Path -LiteralPath $secretPath -PathType Leaf)) {
            throw 'DeepSeek API key is not configured and the local key file was not found.'
        }

        $file = Get-Item -LiteralPath $secretPath
        if ($file.Length -lt 20 -or $file.Length -gt 4096) {
            throw 'The local DeepSeek API key file has an invalid size.'
        }

        $token = [IO.File]::ReadAllText($file.FullName).Trim()
        if ($token.Length -lt 20 -or $token.Length -gt 512 -or $token -match '\s') {
            throw 'The local DeepSeek API key has an invalid format.'
        }

        $env:DEEPSEEK_API_KEY = $token
        $token = $null
        $loadedFromFile = $true
    }

    if ($ValidateOnly) {
        # This probe intentionally reports only readiness, never the value,
        # length, prefix, hash, or source path of the credential.
        [Console]::Out.WriteLine('{"ok":true,"deepseekApiKeyConfigured":true}')
    }
    else {
        $npm = Get-Command npm.cmd -ErrorAction Stop
        & $npm.Source run dev
        $exitCode = $LASTEXITCODE
    }
}
catch {
    # Keep launcher logs actionable without serializing exception objects,
    # command arguments, environment variables, or credential contents.
    [Console]::Error.WriteLine('KANAL AI server could not load its runtime configuration.')
    $exitCode = 1
}
finally {
    if ($loadedFromFile) {
        Remove-Item Env:DEEPSEEK_API_KEY -ErrorAction SilentlyContinue
    }
}

exit $exitCode
