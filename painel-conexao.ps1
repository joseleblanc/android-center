$script:painelConnectionPath = Join-Path $env:LOCALAPPDATA 'Painel\youtube-sender.json'

function Get-PainelEndpoint([string]$value) {
    $value = ($value -split '\r?\n')[0].Trim().TrimEnd('/')
    try {
        $parsed = [Uri]$value
    } catch {
        throw 'Endereço inválido. Copie o endereço do servidor na tela Conexão do app.'
    }

    if ($parsed.Scheme -ne 'http' -or $parsed.Port -ne 8765 `
            -or $parsed.UserInfo -or $parsed.Query -or $parsed.Fragment `
            -or $parsed.AbsolutePath -notin @('/api/whatsapp', '/api/update', '/api/youtube')) {
        throw 'Endereço inválido. Copie o endereço do servidor na tela Conexão do app.'
    }

    try {
        $address = [Net.IPAddress]::Parse($parsed.Host)
    } catch {
        throw 'O endereço do painel precisa ser um IPv4 local.'
    }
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
    return $parsed
}

function ConvertTo-PainelPlainToken([Security.SecureString]$secureValue) {
    $pointer = [IntPtr]::Zero
    try {
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureValue)
        $value = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
        if ($value.StartsWith('Bearer ', [StringComparison]::OrdinalIgnoreCase)) {
            return $value.Substring(7).Trim()
        }
        return $value.Trim()
    } finally {
        if ($pointer -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        }
    }
}

function Save-PainelConnection($connection) {
    $directory = Split-Path -Parent $script:painelConnectionPath
    New-Item -ItemType Directory -Path $directory -Force | Out-Null
    $config = [ordered]@{
        endpoint = $connection.Endpoint.AbsoluteUri.TrimEnd('/')
        protectedToken = ConvertFrom-SecureString $connection.Token
    }
    $config | ConvertTo-Json | Set-Content -LiteralPath $script:painelConnectionPath -Encoding UTF8
}

function Read-PainelConnection {
    $saved = Get-Content -LiteralPath $script:painelConnectionPath -Raw | ConvertFrom-Json
    $endpoint = Get-PainelEndpoint $saved.endpoint
    $token = ConvertTo-SecureString $saved.protectedToken
    return @{ Endpoint = $endpoint; Token = $token }
}

function Get-PainelConnection([switch]$Reconfigure) {
    if (-not $Reconfigure -and (Test-Path -LiteralPath $script:painelConnectionPath -PathType Leaf)) {
        try {
            return Read-PainelConnection
        } catch {
            Write-Warning "Não foi possível usar a conexão salva: $($_.Exception.Message)"
            Write-Warning 'Informe novamente o endereço e o Authorization do app.'
        }
    }

    Write-Host 'A conexão será salva neste perfil do Windows; o Authorization fica criptografado.' -ForegroundColor Gray
    $endpointValue = Read-Host 'Cole o endereço exibido em Conexão no app'
    $endpoint = Get-PainelEndpoint $endpointValue
    $secureAuthorization = Read-Host 'Cole o Authorization copiado no painel (entrada oculta)' -AsSecureString
    try {
        $plainToken = ConvertTo-PainelPlainToken $secureAuthorization
    } finally {
        $secureAuthorization.Dispose()
    }
    if ([string]::IsNullOrWhiteSpace($plainToken)) {
        throw 'O token de autorização está vazio.'
    }

    $connection = @{
        Endpoint = $endpoint
        Token = ConvertTo-SecureString -String $plainToken -AsPlainText -Force
    }
    Save-PainelConnection $connection
    Write-Host 'Conexão salva para os próximos envios.' -ForegroundColor Green
    return $connection
}
