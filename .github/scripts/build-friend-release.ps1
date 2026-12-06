param(
    [Parameter(Mandatory)]
    [ValidatePattern('^\d+\.\d+\.\d+(-[A-Za-z0-9.-]+)?$')]
    [string] $Version
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$runtime = '10.0.15'
$target = 'net10.0-windows10.0.19041.0'
$repo = Join-Path $PSScriptRoot '../..'
Push-Location $repo
try {
    if ((dotnet --version) -ne '10.0.404') {
        throw 'Friend Release requires .NET SDK 10.0.404.'
    }
    if ((Test-Path publish) -or (Test-Path output)) {
        throw 'Use a clean checkout with no publish or output directory.'
    }

    $tools = Join-Path ([IO.Path]::GetTempPath()) ("segra-vpk-" + [guid]::NewGuid())
    dotnet tool install vpk --tool-path $tools --version 1.2.161
    if ($LASTEXITCODE -ne 0) { throw 'Friend Release command failed.' }
    $env:SEGRA_VERSION = $Version
    $env:GITHUB_ACTIONS = 'true'

    Push-Location Frontend
    try {
        npm ci
        if ($LASTEXITCODE -ne 0) { throw 'Friend Release command failed.' }
        npm run build
        if ($LASTEXITCODE -ne 0) { throw 'Friend Release command failed.' }
    } finally {
        Pop-Location
    }

    dotnet restore Segra.csproj -r win-x64 -p:SelfContained=true
    if ($LASTEXITCODE -ne 0) { throw 'Friend Release command failed.' }
    dotnet publish Segra.csproj -c Release -f $target --self-contained -r win-x64 -o publish --no-restore -p:FriendRelease=true -p:Version=$Version
    if ($LASTEXITCODE -ne 0) { throw 'Friend Release command failed.' }

    $config = Get-Content publish/Segra.runtimeconfig.json -Raw | ConvertFrom-Json
    $frameworks = @($config.runtimeOptions.includedFrameworks)
    $frameworkNames = @($frameworks | ForEach-Object { $_.name })
    $coreVersion = ((Get-Item publish/System.Private.CoreLib.dll).VersionInfo.ProductVersion -split '[-+]', 2)[0]
    if ('Microsoft.NETCore.App' -notin $frameworkNames -or 'Microsoft.WindowsDesktop.App' -notin $frameworkNames -or
        ($frameworks | Where-Object { $_.version -ne $runtime }) -or $coreVersion -ne $runtime) {
        throw "Published files do not contain the expected self-contained .NET runtime $runtime."
    }
    Write-Host "Verified published .NET runtime $runtime."

    foreach ($dll in 'vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll', 'concrt140.dll') {
        Copy-Item (Join-Path $env:WINDIR "System32/$dll") publish -ErrorAction Stop
    }

    # Unsigned Friend Releases use OBS hotkeys. The signed release workflows own the UIAccess broker.
    $packArgs = @('pack', '-u', 'Segra', '-v', $Version, '-p', './publish', '-e', 'Segra.exe',
        '-o', './output', '--runtime', 'win-x64', '--channel', 'win', '--packTitle', 'Segra', '--noPortable',
        '-i', './Resources/icon.ico', '-s', './Resources/splash.png', '--splashProgressColor', '#fecb00',
        '--framework', 'webview2')
    & (Join-Path $tools 'vpk.exe') @packArgs
    if ($LASTEXITCODE -ne 0) { throw 'Friend Release command failed.' }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $package = [IO.Compression.ZipFile]::OpenRead((Resolve-Path "output/Segra-$Version-full.nupkg").Path)
    try {
        if (-not $package.GetEntry('lib/app/coreclr.dll') -or
            $package.GetEntry('lib/app/Segra.Hotkeys.exe')) {
            throw 'Package contents do not match the self-contained Friend Release configuration.'
        }
        $reader = [IO.StreamReader]::new($package.GetEntry('Segra.nuspec').Open())
        try {
            [xml] $manifest = $reader.ReadToEnd()
        } finally {
            $reader.Dispose()
        }
        $metadata = $manifest.package.metadata
        if ($metadata.id -ne 'Segra' -or $metadata.channel -ne 'win' -or
            $metadata.rid -ne 'win-x64' -or $metadata.machineArchitecture -ne 'x64') {
            throw 'The package manifest does not match the Friend Release ID, channel, and architecture.'
        }
        Write-Host 'Verified Segra package, win channel, win-x64 runtime.'
    } finally {
        $package.Dispose()
    }
} finally {
    Pop-Location
}
