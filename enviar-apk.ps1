param(
    [switch]$Reconfigurar,
    [string]$ApkPath
)

$ErrorActionPreference = 'Stop'
$connectionHelper = Join-Path $PSScriptRoot 'painel-conexao.ps1'
. $connectionHelper
$secureToken = $null

try {
    Write-Host 'Atualizador do APK do Painel' -ForegroundColor Cyan
    Write-Host 'Mantenha o app aberto e o PC na mesma rede Wi-Fi.' -ForegroundColor Gray

    $connection = Get-PainelConnection -Reconfigure:$Reconfigurar
    $secureToken = $connection.Token
    $token = ConvertTo-PainelPlainToken $secureToken
    if ([string]::IsNullOrWhiteSpace($token)) {
        throw 'O token salvo está vazio. Execute EnviarApk.bat -Reconfigurar.'
    }

    if ([string]::IsNullOrWhiteSpace($ApkPath)) {
        $ApkPath = Join-Path $PSScriptRoot 'app-debug.apk'
    } elseif (-not [IO.Path]::IsPathRooted($ApkPath)) {
        $ApkPath = Join-Path $PSScriptRoot $ApkPath
    }
    $resolvedApk = (Resolve-Path -LiteralPath $ApkPath -ErrorAction Stop).Path
    $apkItem = Get-Item -LiteralPath $resolvedApk
    if ($apkItem.PSIsContainer -or $apkItem.Length -le 0) {
        throw 'O caminho informado não contém um arquivo APK válido.'
    }
    if ($apkItem.Length -gt 30MB) {
        throw 'O APK excede o limite de 30 MB.'
    }

    $updateUrl = 'http://{0}:8765/api/apk' -f $connection.Endpoint.Host
    $headers = @{ Authorization = "Bearer $token" }
    $defaultProxy = [Net.WebRequest]::DefaultWebProxy
    try {
        [Net.WebRequest]::DefaultWebProxy = $null
        $result = Invoke-RestMethod `
            -Uri $updateUrl `
            -Method Post `
            -Headers $headers `
            -ContentType 'application/vnd.android.package-archive' `
            -InFile $resolvedApk `
            -TimeoutSec 120
    } finally {
        [Net.WebRequest]::DefaultWebProxy = $defaultProxy
    }
    if ($result.received -ne $true) {
        throw 'O celular não confirmou o recebimento do APK.'
    }

    Write-Host 'APK enviado. Confirme a instalação na tela do Android.' -ForegroundColor Green
} catch {
    $message = $_.Exception.Message
    $response = $_.Exception.Response
    if ($response -and [int]$response.StatusCode -eq 401) {
        $message = 'Token inválido. Copie novamente o Authorization na tela Conexão do app.'
    } elseif ($response -and [int]$response.StatusCode -eq 404) {
        $message = 'O app instalado não oferece atualização de APK. Instale primeiro um APK que inclua esse recurso.'
    } elseif ($response -and [int]$response.StatusCode -eq 413) {
        $message = 'O APK excede o limite de 30 MB.'
    }
    Write-Host "Falha ao enviar APK: $message" -ForegroundColor Red
} finally {
    if ($secureToken) {
        $secureToken.Dispose()
    }
}
