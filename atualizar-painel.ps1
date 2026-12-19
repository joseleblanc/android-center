$ErrorActionPreference = 'Stop'
$zipPath = $null
$tokenPointer = [IntPtr]::Zero

try {
    Write-Host 'Atualizador do Painel Android' -ForegroundColor Cyan
    Write-Host 'Mantenha o aplicativo aberto e conectado ao mesmo Wi-Fi do PC.' -ForegroundColor Gray

    $endpoint = Read-Host 'Cole o endereço copiado no painel (http://IP:8765/api/whatsapp)'
    $endpoint = ($endpoint -split '\r?\n')[0].Trim().TrimEnd('/')
    $parsedEndpoint = [Uri]$endpoint
    if ($parsedEndpoint.Scheme -ne 'http' -or $parsedEndpoint.Port -ne 8765 `
            -or $parsedEndpoint.UserInfo -or $parsedEndpoint.Query -or $parsedEndpoint.Fragment `
            -or ($parsedEndpoint.AbsolutePath -ne '/api/whatsapp' `
            -and $parsedEndpoint.AbsolutePath -ne '/api/update')) {
        throw 'Endereço inválido. Copie o endereço do servidor na tela Conexão do aplicativo.'
    }
    $address = [Net.IPAddress]::Parse($parsedEndpoint.Host)
    if ($address.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork) {
        throw 'O endereço do painel precisa ser um IPv4 local.'
    }
    $octets = $address.GetAddressBytes()
    $privateAddress = $octets[0] -eq 10 `
        -or ($octets[0] -eq 172 -and $octets[1] -ge 16 -and $octets[1] -le 31) `
        -or ($octets[0] -eq 192 -and $octets[1] -eq 168)
    if (-not $privateAddress) {
        throw 'O endereço não parece pertencer à rede local. Confira o Wi-Fi e tente novamente.'
    }
    $updateUrl = 'http://{0}:8765/api/update' -f $parsedEndpoint.Host

    $secureAuthorization = Read-Host 'Cole o Authorization copiado no painel (entrada oculta)' -AsSecureString
    $tokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureAuthorization)
    $authorization = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPointer)
    if ($authorization.StartsWith('Bearer ', [StringComparison]::OrdinalIgnoreCase)) {
        $token = $authorization.Substring(7).Trim()
    } else {
        $token = $authorization.Trim()
    }
    if ([string]::IsNullOrWhiteSpace($token)) {
        throw 'O token de autorização está vazio.'
    }

    $names = @('index.html', 'script.js', 'style.css')
    foreach ($name in $names) {
        $file = Join-Path $PSScriptRoot $name
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
            throw "Arquivo do painel não encontrado: $name"
        }
    }

    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zipPath = Join-Path ([IO.Path]::GetTempPath()) (
        'painel-update-' + [Guid]::NewGuid().ToString('N') + '.zip')
    $archive = [IO.Compression.ZipFile]::Open(
        $zipPath,
        [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($name in $names) {
            $file = Join-Path $PSScriptRoot $name
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $archive,
                $file,
                $name,
                [IO.Compression.CompressionLevel]::Optimal)
        }
    } finally {
        $archive.Dispose()
    }

    $headers = @{ Authorization = "Bearer $token" }
    $defaultProxy = [Net.WebRequest]::DefaultWebProxy
    try {
        [Net.WebRequest]::DefaultWebProxy = $null
        $result = Invoke-RestMethod `
            -Uri $updateUrl `
            -Method Post `
            -Headers $headers `
            -ContentType 'application/zip' `
            -InFile $zipPath `
            -TimeoutSec 30
    } finally {
        [Net.WebRequest]::DefaultWebProxy = $defaultProxy
    }
    if ($result.updated -ne $true) {
        throw 'O celular não confirmou a atualização.'
    }

    Write-Host 'Atualização enviada. O painel será recarregado no celular.' -ForegroundColor Green
} catch {
    $message = $_.Exception.Message
    $response = $_.Exception.Response
    if ($response -and [int]$response.StatusCode -eq 401) {
        $message = 'Token inválido. Copie novamente o Authorization na tela Conexão do app.'
    } elseif ($response -and [int]$response.StatusCode -eq 404) {
        $message = 'O servidor respondeu 404. Confira se o app está aberto e se o endereço é do celular certo; se estiver correto, o APK precisa conter o endpoint /api/update.'
    }
    Write-Host "Falha ao atualizar: $message" -ForegroundColor Red
} finally {
    if ($tokenPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPointer)
    }
    if ($zipPath -and (Test-Path -LiteralPath $zipPath)) {
        Remove-Item -LiteralPath $zipPath -Force
    }
}

