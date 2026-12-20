# Painel Android

O APK inclui o servidor local para atualizar o painel e receber links do YouTube.
**Não precisa instalar nem manter o Termux.**

## Gerar o APK

Envie as alterações ao GitHub e execute **Actions → Build Android APK → Run workflow**.
Baixe `painel-debug-apk` nos artefatos da execução; o número da execução define
a versão do APK. A keystore persistente é opcional: sem ela, o workflow usa a
assinatura debug padrão.

## Atualizar o painel pelo PC

Instale uma vez o APK que inclui o atualizador. Depois, para mudanças em
`index.html`, `script.js` ou `style.css`, mantenha o app aberto e os dois
dispositivos na mesma rede Wi-Fi. Execute `EnviarAtualizacao.bat`, cole o
endereço se for solicitado e informe o `Authorization` copiado em **Conexão**
no app a cada envio. O código é solicitado com entrada oculta e não é salvo no PC.
O celular recebe os arquivos e recarrega a tela sem reinstalar o APK. Alterações
nativas do Android ainda exigem gerar e instalar outro APK.
Use uma rede Wi-Fi confiável; não encaminhe a porta `8765` para a internet nem
compartilhe o token.
Se o atualizador retornar 404, feche e reabra o app, copie o endereço novamente
em **Conexão** e confirme que instalou o APK da execução mais recente.

## Instalar o APK manualmente

Baixe o artefato `painel-debug-apk` em **Actions → Build Android APK** e extraia
`app-debug.apk`. Transfira o APK ao celular (por USB, nuvem ou outro método),
abra-o no Android e confirme a instalação. Se solicitado, permita a instalação
de apps pela origem que abriu o arquivo.

O Android mantém o app e os dados quando o APK usa o mesmo `applicationId`, a
mesma chave de assinatura e uma versão igual ou mais nova. Se a assinatura for
diferente, o Android recusa a atualização; desinstalar antes apaga os dados.
Sem a keystore persistente, a assinatura debug pode mudar entre builds e exigir
uma reinstalação manual.

Opcionalmente, configure uma assinatura persistente para atualizar sem
reinstalar. Gere uma keystore uma única vez com o `keytool` do JDK e guarde-a em
local seguro, fora do repositório. No PowerShell, por exemplo:

```powershell
keytool -genkeypair -v -keystore "$HOME\painel-signing.jks" -alias painel -keyalg RSA -keysize 2048 -validity 10000
```

Codifique-a em Base64 no PowerShell com
`[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\caminho\painel.jks"))`.
Em **Settings → Secrets and variables → Actions** do repositório, crie os
Secrets `PAINEL_SIGNING_KEY_BASE64` (o resultado Base64),
`PAINEL_SIGNING_STORE_PASSWORD`, `PAINEL_SIGNING_KEY_ALIAS` e
`PAINEL_SIGNING_KEY_PASSWORD` (use o alias `painel` do exemplo). O workflow
falha se apenas parte dos Secrets for configurada. Se nenhum for configurado,
gera o APK com assinatura debug, que pode mudar entre execuções.

O Android não permite trocar a chave de assinatura de um app instalado. Se a
chave persistente não corresponder à do app atual, não será possível atualizá-lo
por cima; a migração exige desinstalar e instalar o APK assinado com a nova
chave, o que apaga os dados locais. Se os APKs anteriores foram gerados sem
Secrets de assinatura, pode ser necessária uma reinstalação única antes de
receber atualizações assinadas pela nova keystore.

## Telas do painel

Deslize horizontalmente ou toque nos indicadores na parte inferior para alternar
entre o painel principal, as cotações, o calendário, o cronômetro, o YouTube e a tela Rede. As cotações de moedas
podem ser consultadas uma por vez, com um gráfico dos últimos 30 dias, usando a
internet e sem chave de API. O painel principal também mostra qualidade do ar,
índice UV e horários de nascer e pôr do sol. Os eventos do calendário podem ser
adicionados ou removidos, repetir mensal ou anualmente e ficam salvos localmente.
O painel principal também inclui um bloco de anotações com salvamento automático
local no aparelho.
O cronômetro oferece pausa, retomada e registro de voltas, mantendo o estado
mesmo ao fechar e reabrir o painel. A tela do YouTube carrega vídeos e playlists
no player oficial incorporado; requer internet e alguns vídeos podem bloquear a
reprodução incorporada. A tela Rede mede latência HTTP, download e upload usando
os servidores de teste do Cloudflare, com transferência de até 7 MB por teste.
Também gera localmente um QR Code de Wi-Fi: no Android, o nome da rede pode ser
pré-preenchido na configuração nativa e a senha é informada uma vez. As
credenciais ficam criptografadas com uma chave do Android Keystore, fora do
código-fonte; a aba exibe somente o QR ampliado. O app não consegue ler a senha
salva do Wi-Fi e não envia as credenciais pela internet. Para alterar a rede,
use **Configurar Wi-Fi** na própria tela. Esse armazenamento protegido requer
um APK atualizado; o envio somente dos arquivos web não inclui o código nativo.

## Enviar um link do YouTube ao painel

- **Pelo Android:** no app do YouTube, toque em **Compartilhar** e escolha
  **Painel**. O app abre a tela do YouTube e carrega o link recebido.
- **Pelo PC:** mantenha o Painel aberto no celular, na mesma rede Wi-Fi do PC.
  Execute `EnviarLinkYoutube.bat`, informe o `Authorization` da tela **Conexão**
  (solicitado a cada envio) e cole o link do vídeo ou da playlist. O endereço do
  painel fica salvo localmente; use `EnviarLinkYoutube.bat -Reconfigurar` ou
  `EnviarAtualizacao.bat -Reconfigurar` para alterá-lo.

O recebimento pelo Android e pela rede Wi-Fi requer instalar uma vez um APK que
inclua esse recurso. Depois disso, o envio de links pelo PC não exige reinstalar
o APK. Os utilitários guardam somente o endereço do painel no perfil do Windows;
o `Authorization` não é armazenado e é pedido novamente em cada envio. Um token
protegido de execuções antigas é removido quando o utilitário é usado. A URL usa
o IP local do celular e pode mudar se o roteador atribuir outro endereço; para
mantê-la estável, configure uma reserva DHCP para o celular no roteador. A
reprodução continua sujeita às regras de incorporação do YouTube. O token do app
é mantido entre reinicializações e atualizações normais; limpar os dados ou
reinstalar o app pode gerar outro.

## Conexão do servidor

Toque em **Conexão** no painel para consultar o endereço local do servidor e
copiar o `Authorization`. O servidor na porta `8765` é usado pelos utilitários
do PC para atualizar os arquivos web ou enviar um link do YouTube. Os utilitários
solicitam o `Authorization` a cada execução; mantenha o app aberto e os
dispositivos na mesma rede Wi-Fi.
