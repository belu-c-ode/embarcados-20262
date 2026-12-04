# FloodWatch

Protótipo acadêmico de monitoramento de enchentes com ESP32, AWS e Ionic/Angular. Coleta telemetria ambiental, classifica risco localmente e permite controle remoto autenticado de uma cancela simulada.

**[Painel público](https://d2v7ggl1iajtnf.cloudfront.net)**

## Arquitetura

``` mermaid
flowchart LR
  subgraph EDGE[Estação simulada - Wokwi]
    S[HC-SR04 e DHT22] --> E[ESP32]
    E --> A[Buzzer e servo SG90]
  end
  subgraph AWS[Nuvem AWS]
    I[AWS IoT Core] -->|IoT Rule| D[(DynamoDB)]
    L[Lambda - consultas] <-->|Leitura| D
    G[API Gateway] <-->|HTTP JSON| L
    G --> C[Lambda - autenticação e controle]
    C -->|Publicação MQTT| I
    B[(S3 privado)] --> F[CloudFront]
  end
  E -->|MQTT TLS - telemetria| I
  I -->|MQTT TLS - comandos| E
  F -->|HTTPS - arquivos web| U[Navegador - Ionic Angular]
  U <-->|HTTPS - API| G
```

## Funcionalidades

- Monitoramento de nível da água, temperatura e umidade.
- Classificação normal, atenção e crítico com histerese.
- Histórico de telemetria e painel web público.
- Controle remoto autenticado: OPEN, CLOSE e AUTO.
- Proteção local contra abertura insegura.
- Infraestrutura versionada com AWS CDK e hospedagem HTTPS.

## Organização

| Caminho               | Conteúdo                                                           |
|-----------------------|--------------------------------------------------------------------|
| `infrastructure/cdk/` | Projeto CDK em TypeScript                                          |
| `frontend/frontend/`  | Aplicação Ionic/Angular                                            |
| Firmware ESP32        | Sketch e configuração Wokwi (consultar localização no repositório) |

## Execução

Pré-requisitos: Node.js compatível com Angular, npm, AWS CLI autenticada, CDK bootstrap na conta/região e ambiente Wokwi com certificados do dispositivo. Nunca publique segredos.

``` bash
cd frontend/frontend
npm ci
npx ng build
```

O build deve gerar `www/index.html`. Para desenvolvimento local, utilize `npx ionic serve` se a CLI estiver disponível, ou `npx ng serve`.

Para atualizar apenas a hospedagem, a partir da raiz:

``` bash
cd infrastructure/cdk
npm ci
npx cdk synth FloodWatch-Hosting --quiet
npx cdk diff FloodWatch-Hosting
npx cdk deploy FloodWatch-Hosting
```

Para uma instalação nova, consulte a documentação de infraestrutura e configure primeiro IoT, banco e API; atualize o endpoint do frontend antes de compilar. A URL pública é emitida no output `WebsiteURL`.