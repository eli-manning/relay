# Installs Relay, or updates it, on Windows.
#   irm https://raw.githubusercontent.com/eli-manning/relay/main/install.ps1 | iex
# It downloads the latest release from github.com/eli-manning/relay, checks it, and installs it for you only (no admin).
& {
  $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $from = 'https://github.com/eli-manning/relay/releases/latest/download'
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('relay-' + [guid]::NewGuid())
  New-Item -ItemType Directory $tmp | Out-Null
  try {
    if (Get-Process Relay -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$env:LOCALAPPDATA\Programs\*" }) { throw 'Relay is open. Close it, then run this again.' }
    Invoke-WebRequest "$from/latest.yml" -OutFile "$tmp\latest.yml" -UseBasicParsing
    $list = Get-Content "$tmp\latest.yml" -Raw
    $file = [regex]::Match($list, '(?m)^path: (Relay-[\w.-]+\.exe)\s*$').Groups[1].Value
    $want = [regex]::Match($list, '(?m)^sha512: (\S+)').Groups[1].Value
    if (-not $file -or -not $want) { throw 'No Windows download was found.' }
    Write-Host "Downloading $file (about 170 MB)..."
    Invoke-WebRequest "$from/$file" -OutFile "$tmp\$file" -UseBasicParsing
    $hex = (Get-FileHash "$tmp\$file" -Algorithm SHA512).Hash
    $bytes = New-Object byte[] 64
    for ($i = 0; $i -lt 64; $i++) { $bytes[$i] = [Convert]::ToByte($hex.Substring($i * 2, 2), 16) }
    if ([Convert]::ToBase64String($bytes) -cne $want) { throw 'The download does not match the release, so it was not installed. Try again.' }
    Write-Host 'Installing...'
    $p = Start-Process "$tmp\$file" -ArgumentList '/S' -Wait -PassThru
    if ($p.ExitCode -ne 0) { throw "The installer stopped with code $($p.ExitCode)." }
    $exe = Get-ChildItem "$env:LOCALAPPDATA\Programs" -Recurse -Filter Relay.exe -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $exe) { throw 'The installer finished, but Relay was not found.' }
    Write-Host "Relay $($exe.VersionInfo.ProductVersion) is installed. You can open it from the Start menu."
    if (-not $env:RELAY_NO_OPEN) { Start-Process $exe.FullName }
  } finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
