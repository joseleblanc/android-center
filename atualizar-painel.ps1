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
        throw 'O Authorization informado está vazio. Execute novamente e cole o código da tela Conexão.'
    }
    $updateUrl = 'http://{0}:8765/api/update' -f $parsedEndpoint.Host

    $names = @('index.html', 'script.js', 'style.css')
    foreach ($name in $names) {
        $file = Join-Path $PSScriptRoot $name
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
            throw "Arquivo do painel não encontrado: $name"
        }
    }

    $carouselDir = Join-Path $PSScriptRoot 'img-carrossel'
    $carouselFiles = @()
    if (Test-Path -LiteralPath $carouselDir -PathType Container) {
        $carouselFiles = Get-ChildItem -LiteralPath $carouselDir -File -Recurse |
            Where-Object { $_.Extension -match '^\.(jpe?g|png|webp|gif|avif)$' } |
            Sort-Object FullName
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

        $basePath = $PSScriptRoot.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
        foreach ($imgFile in $carouselFiles) {
            $relativePath = $imgFile.FullName.Substring($basePath.Length) -replace '\\', '/'
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $archive,
                $imgFile.FullName,
                $relativePath,
                [IO.Compression.CompressionLevel]::Optimal)
        }
    } finally {
        $archive.Dispose()
    }

    Write-Host ("Pacote pronto: 3 arquivos base + {0} imagem(ns) de img-carrossel." -f $carouselFiles.Count) -ForegroundColor Gray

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
            -TimeoutSec 60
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
        $message = 'O servidor respondeu 404. Confira se o app está aberto, se o endereço é do celular certo e se o app instalado está atualizado.'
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