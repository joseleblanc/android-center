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
detectado após conceder permissão de localização e ativar a localização do
dispositivo; a senha deve ser digitada, pois o Android não permite que o app leia
a senha salva. O nome e a senha usados no QR não são salvos nem enviados pela
internet.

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
