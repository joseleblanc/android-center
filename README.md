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
entre o painel principal, as cotações e o calendário. As cotações de moedas
podem ser consultadas uma por vez, com um gráfico dos últimos 30 dias, usando a
internet e sem chave de API. O painel principal também mostra qualidade do ar,
índice UV e horários de nascer e pôr do sol. Os eventos do calendário podem ser
adicionados ou removidos e ficam salvos localmente no aparelho.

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
