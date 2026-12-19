param([switch]$Reconfigurar)

$ErrorActionPreference = 'Stop'
$connectionHelper = Join-Path $PSScriptRoot 'painel-conexao.ps1'
. $connectionHelper
$zipPath = $null
$secureToken = $null

try {
    Write-Host 'Atualizador do Painel Android' -ForegroundColor Cyan
    Write-Host 'Mantenha o aplicativo aberto e conectado ao mesmo Wi-Fi do PC.' -ForegroundColor Gray

    $connection = Get-PainelConnection -Reconfigure:$Reconfigurar
    $parsedEndpoint = $connection.Endpoint
    $secureToken = $connection.Token
    $token = ConvertTo-PainelPlainToken $secureToken
    if ([string]::IsNullOrWhiteSpace($token)) {
        throw 'O token salvo está vazio. Execute EnviarAtualizacao.bat -Reconfigurar.'
    }
    $updateUrl = 'http://{0}:8765/api/update' -f $parsedEndpoint.Host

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
    if ($secureToken) {
        $secureToken.Dispose()
    }
    if ($zipPath -and (Test-Path -LiteralPath $zipPath)) {
        Remove-Item -LiteralPath $zipPath -Force
    }
}

