# Firmware — FloodWatch

Estação `estacao01`, ESP32 simulado no Wokwi, firmware Arduino/C++. Bibliotecas: DHT, ESP32Servo, WiFiClientSecure e PubSubClient.

## Circuito

| Componente   | GPIO |
|--------------|------|
| HC-SR04 TRIG | 5    |
| HC-SR04 ECHO | 18   |
| DHT22        | 4    |
| Buzzer       | 19   |
| Servo SG90   | 23   |

Para montagem física, verifique alimentação e níveis lógicos (especialmente ECHO do HC-SR04), pois a simulação não substitui a validação elétrica.

## Regras de negócio

| Estado  | Entrada em condição de elevação | Resposta local                                    |
|---------|---------------------------------|---------------------------------------------------|
| Normal  | Abaixo de 31%                   | Buzzer inativo; cancela aberta em modo automático |
| Atenção | A partir de 31%                 | Alerta sonoro; cancela aberta em modo automático  |
| Crítico | A partir de 66%                 | Alerta sonoro e fechamento da cancela             |

A histerese utiliza limites de retorno de 27% e 60%, evitando alternâncias repetidas perto dos limiares. Os limites são parâmetros demonstrativos, não critérios hidrológicos validados. Em canal de 100 cm, o nível é calculado por `100 - distância_cm`; o percentual corresponde à altura relativa à capacidade. O fechamento manual pode prevalecer nos estados seguros. A abertura manual é rejeitada em condição crítica ou leitura inválida; o modo automático restaura o controle local. O estado do servo é comandado, não medido por sensor de posição.

## MQTT

| Tópico                           | Direção          |
|----------------------------------|------------------|
| `floodwatch/estacao01/telemetry` | ESP32 → IoT Core |
| `floodwatch/estacao01/commands`  | IoT Core → ESP32 |

Telemetria aproximadamente a cada cinco segundos. Comandos em texto simples `OPEN`, `CLOSE`, `AUTO`, sem retenção. A conexão utiliza TLS na porta 8883. Configure o endpoint IoT, certificado, chave privada e CA no ambiente de simulação, sem publicar `secrets.h` com credenciais reais.

Campos da telemetria da implementação discutida: `deviceId`, `temperature`, `humidity`, `water_level_cm`, `distance_cm`, `level_percent`, `risk`, `barrier_state`, `barrier_mode`, `buzzer_active`, `safety_lock`, `last_command`, `command_result`. O timestamp é acrescentado pela regra IoT. O resultado do último comando não é uma confirmação correlacionada por ID.

## Validação

Execute a simulação, altere a distância ultrassônica, observe os estados e acompanhe a telemetria. Teste os comandos em condição segura e a rejeição de abertura em risco crítico. O comando CLOSE foi confirmado durante o desenvolvimento; os demais cenários devem ser registrados na validação final. A reconexão pode bloquear temporariamente o loop; não utilize o protótipo como sistema de segurança real.
