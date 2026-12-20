# Painel Android

O APK inclui o servidor de notificações. **Não precisa instalar nem manter o Termux.**

## Gerar o APK

Envie as alterações ao GitHub e execute **Actions → Build Android APK → Run workflow**.
Baixe `painel-debug-apk` nos artefatos da execução.

## Atualizar o painel pelo PC

Instale uma vez o APK que inclui o atualizador. Depois, para mudanças em
`index.html`, `script.js` ou `style.css`, mantenha o app aberto e os dois
dispositivos na mesma rede Wi-Fi. Execute `EnviarAtualizacao.bat`, cole o
endereço e o `Authorization` copiados em **Conexão** no app. O celular recebe
os arquivos e recarrega a tela sem reinstalar o APK. Alterações nativas do
Android ainda exigem gerar e instalar outro APK.
Use uma rede Wi-Fi confiável; não encaminhe a porta `8765` para a internet nem
compartilhe o token.
Se o atualizador retornar 404, feche e reabra o app, copie o endereço novamente
em **Conexão** e confirme que instalou o APK da execução mais recente.

## Atualizar o APK sem desinstalar

Baixe o APK de uma nova execução de **Actions → Build Android APK** e coloque-o
como `app-debug.apk` na pasta do projeto. Com o Painel aberto no celular e ambos
na mesma rede Wi-Fi, execute `EnviarApk.bat`. Também é possível informar outro
caminho: `EnviarApk.bat "C:\caminho\painel.apk"`.

Na primeira atualização, o Android pode pedir permissão para instalar apps
enviados por esta origem; depois, confirme a instalação na tela do instalador.
O app e seus dados são mantidos quando o APK tem o mesmo `applicationId` e a
mesma chave de assinatura. Se a assinatura for diferente, o atualizador recusa
o arquivo — não desinstale o app para contornar isso, pois os dados locais seriam
apagados. O APK enviado pode ter até 30 MB.

Para manter a mesma assinatura entre builds do GitHub Actions, gere uma keystore
uma única vez com o `keytool` do JDK e guarde-a em local seguro, fora do
repositório. Codifique-a em Base64 no PowerShell com
`[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\caminho\painel.jks"))`.
Em **Settings → Secrets and variables → Actions** do repositório, crie os
Secrets `PAINEL_SIGNING_KEY_BASE64` (o resultado Base64),
`PAINEL_SIGNING_STORE_PASSWORD`, `PAINEL_SIGNING_KEY_ALIAS` e
`PAINEL_SIGNING_KEY_PASSWORD`. Sem esses Secrets, o workflow usa a assinatura
debug padrão, que pode não ser igual entre execuções.

O Android não permite trocar a chave de assinatura de um app instalado. Se a
chave persistente não corresponder à do app atual, não será possível atualizá-lo
por cima; a migração exige desinstalar e instalar o APK assinado com a nova
chave, o que apaga os dados locais. O atualizador nunca desinstala o app
automaticamente.

## Telas do painel

Deslize horizontalmente ou toque nos indicadores na parte inferior para alternar
entre o painel principal, as cotações, o calendário, o cronômetro, o YouTube e a tela Rede. As cotações de moedas
podem ser consultadas uma por vez, com um gráfico dos últimos 30 dias, usando a
internet e sem chave de API. O painel principal também mostra qualidade do ar,
índice UV e horários de nascer e pôr do sol. Os eventos do calendário podem ser
adicionados ou removidos, repetir mensal ou anualmente e ficam salvos localmente.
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

## Assistente de voz com Gemini

1. Abra **Google AI Studio** em <https://aistudio.google.com/app/apikey> e crie
   uma chave da API Gemini. O modelo usado tem nível gratuito, sujeito à
   disponibilidade e aos limites definidos pelo Google.
2. No painel, toque em **Gemini**, cole a chave e salve. Ela fica no
   armazenamento local deste aparelho e é enviada diretamente à API do Google.
   No nível gratuito, o Google pode usar perguntas e respostas para melhorar os
   produtos. Não publique nem compartilhe a chave.
3. Toque em **Voz** e faça uma pergunta em português. A resposta aparece no
   painel e é lida em voz alta quando a síntese de voz estiver disponível.
   Comandos como “tocar música de [artista ou faixa]” abrem a busca no YouTube
   Music; escolha um resultado para iniciar a reprodução.

O reconhecimento de voz do APK usa o serviço de fala disponível no Android. Em
navegadores, o comando requer suporte à Web Speech API. Para instalar a
integração nativa de voz, gere e instale um APK atualizado; o envio somente dos
arquivos web não adiciona essa ponte nativa. A reprodução automática pode ser
impedida pelo YouTube Music ou pelo Android.

## Enviar um link do YouTube ao painel

- **Pelo Android:** no app do YouTube, toque em **Compartilhar** e escolha
  **Painel**. O app abre a tela do YouTube e carrega o link recebido.
- **Pelo PC:** mantenha o Painel aberto no celular, na mesma rede Wi-Fi do PC.
  Execute `EnviarLinkYoutube.bat`, cole o endereço e o `Authorization` da tela
  **Conexão** e depois cole o link do vídeo ou da playlist.

O recebimento pelo Android e pela rede Wi-Fi requer instalar uma vez um APK que
inclua esse recurso. Depois disso, o envio de links pelo PC não exige reinstalar
o APK. O remetente salva o endereço e protege o token no perfil atual do Windows;
nas próximas execuções, ambos os utilitários reutilizam essa conexão sem pedir
novamente. Para trocar URL ou token, execute `EnviarLinkYoutube.bat -Reconfigurar`
ou `EnviarAtualizacao.bat -Reconfigurar`. A URL usa o IP local do celular e pode
mudar se o roteador atribuir outro endereço; para mantê-la estável, configure
uma reserva DHCP para o celular no roteador. A reprodução continua sujeita às
regras de incorporação do YouTube. O token do app é mantido entre reinicializações
e atualizações normais; limpar os dados ou reinstalar o app pode gerar outro.

## Ligar o MacroDroid

1. Instale e abra o APK no celular que exibirá o painel. Mantenha-o aberto.
2. Na primeira abertura, copie o endereço e o cabeçalho `Authorization` mostrados.
   Para consultar de novo, toque em **Conexão** no painel.
3. No MacroDroid do celular que recebe as notificações do WhatsApp, crie uma macro
   com o gatilho **Notificação recebida** e uma ação de solicitação HTTP **POST**.
4. Os celulares precisam estar na mesma rede Wi-Fi. Configure a URL copiada,
   o cabeçalho `Authorization` copiado e `Content-Type: text/plain`.
5. No corpo, insira o texto mágico do título/remetente, digite `|` e insira o
   texto mágico da mensagem. Exemplo do formato:

   ```text
   Nome do remetente|Conteúdo da mensagem
   ```

O formato simples `text/plain` aceita aspas e quebras de linha na mensagem sem
precisar escapar conteúdo dentro de JSON. O servidor também aceita o formato
JSON para compatibilidade.

O APK escuta na porta `8765`, autentica os envios com um token privado e mantém
as notificações temporariamente em memória. A mensagem mais recente aparece
abaixo da previsão semanal e permanece até a chegada da próxima. O painel precisa
estar aberto para exibir os alertas; o servidor para quando o app é encerrado ou
o Android encerra seu processo. A rede Wi-Fi deve permitir comunicação entre os dispositivos.
