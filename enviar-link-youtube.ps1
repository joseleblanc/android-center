param([switch]$Reconfigurar)

$ErrorActionPreference = 'Stop'
$connectionHelper = Join-Path $PSScriptRoot 'painel-conexao.ps1'
. $connectionHelper
$secureToken = $null

try {
    Write-Host 'Enviar link do YouTube para o Painel Android' -ForegroundColor Cyan
    Write-Host 'Mantenha o Painel aberto e os dois dispositivos na mesma rede Wi-Fi.' -ForegroundColor Gray

    $connection = Get-PainelConnection -Reconfigure:$Reconfigurar
    $parsedEndpoint = $connection.Endpoint
    $secureToken = $connection.Token
    $token = ConvertTo-PainelPlainToken $secureToken
    if ([string]::IsNullOrWhiteSpace($token)) {
        throw 'O Authorization informado está vazio. Execute novamente e cole o código da tela Conexão.'
    }

    $youtubeUrl = (Read-Host 'Cole o link do vídeo ou playlist do YouTube').Trim()
    try {
        $parsedYoutubeUrl = [Uri]$youtubeUrl
    } catch {
        throw 'Link inválido. Cole um endereço completo do YouTube.'
    }
    $allowedHosts = @(
        'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
        'youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com'
    )
    if ($parsedYoutubeUrl.Scheme -notin @('http', 'https') `
            -or $parsedYoutubeUrl.UserInfo `
            -or $parsedYoutubeUrl.Host -notin $allowedHosts) {
        throw 'O link precisa ser de um endereço oficial do YouTube.'
    }

    $youtubeEndpoint = 'http://{0}:8765/api/youtube' -f $parsedEndpoint.Host
    $payload = ConvertTo-Json -InputObject @{ url = $youtubeUrl } -Compress
    $body = [Text.Encoding]::UTF8.GetBytes($payload)
    $headers = @{ Authorization = "Bearer $token" }
    $defaultProxy = [Net.WebRequest]::DefaultWebProxy
    try {
        [Net.WebRequest]::DefaultWebProxy = $null
        $result = Invoke-RestMethod `
            -Uri $youtubeEndpoint `
            -Method Post `
            -Headers $headers `
            -ContentType 'application/json; charset=utf-8' `
            -Body $body `
            -TimeoutSec 15
    } finally {
        [Net.WebRequest]::DefaultWebProxy = $defaultProxy
    }
    if ($result.received -ne $true) {
        throw 'O celular não confirmou o recebimento do link.'
    }

    Write-Host 'Link enviado. O painel abrirá a tela do YouTube no celular.' -ForegroundColor Green
} catch {
    $message = $_.Exception.Message
    $response = $_.Exception.Response
    if ($response -and [int]$response.StatusCode -eq 401) {
        $message = 'Token inválido. Copie novamente o Authorization na tela Conexão do app.'
    } elseif ($response -and [int]$response.StatusCode -eq 404) {
        $message = 'O servidor respondeu 404. Atualize/instale um APK que inclua o recebimento de links do YouTube.'
    } elseif ($response -and [int]$response.StatusCode -eq 400) {
        $message = 'O app rejeitou o link. Use uma URL válida de vídeo ou playlist do YouTube.'
    }
    Write-Host "Falha ao enviar: $message" -ForegroundColor Red
} finally {
    if ($secureToken) {
        $secureToken.Dispose()
    }
}
