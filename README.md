# Painel Android

O APK inclui o servidor de notificações. **Não precisa instalar nem manter o Termux.**

## Gerar o APK

Envie as alterações ao GitHub e execute **Actions → Build Android APK → Run workflow**.
Baixe `painel-debug-apk` nos artefatos da execução.

## Ligar o MacroDroid

1. Instale e abra o APK no celular que exibirá o painel. Mantenha-o aberto.
2. Na primeira abertura, copie o endereço e o cabeçalho `Authorization` mostrados.
   Para consultar de novo, toque em **Conexão** no painel.
3. No MacroDroid do celular que recebe as notificações do WhatsApp, crie uma macro
   com o gatilho **Notificação recebida** e uma ação de solicitação HTTP **POST**.
4. Os celulares precisam estar na mesma rede Wi-Fi. Configure a URL copiada,
   o cabeçalho `Authorization` copiado e `Content-Type: application/json`.
5. No corpo JSON, envie `de` com o texto do título/remetente e `texto` com o
   texto da notificação, usando os valores mágicos do gatilho de notificação do
   MacroDroid. Exemplo do formato:

   ```json
   {"de":"Nome do remetente","texto":"Conteúdo da mensagem"}
   ```

O APK escuta na porta `8765`, autentica os envios com um token privado e mantém
as notificações temporariamente em memória. A mensagem mais recente aparece
abaixo da previsão semanal e permanece até a chegada da próxima. O painel precisa
estar aberto para exibir os alertas; o servidor para quando o app é encerrado ou
o Android encerra seu processo. A rede Wi-Fi deve permitir comunicação entre os dispositivos.
