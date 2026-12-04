# Infraestrutura AWS — FloodWatch

Região principal: `us-east-2`. IaC: AWS CDK v2 (versão observada 2.278.0), TypeScript e CloudFormation.

``` mermaid
flowchart TD
  R[GitHub / Codespaces] --> C[AWS CDK - TypeScript]
  C -->|cdk synth| T[Templates CloudFormation]
  T -->|cdk deploy| CF[AWS CloudFormation]
  CF --> I[FloodWatch-IoT]
  CF --> D[FloodWatch-Database]
  CF --> A[FloodWatch-API]
  CF --> H[FloodWatch-Hosting]
  I -->|Dependência| D
  D -->|Dependência| A
```

| Serviço            | Responsabilidade                                             |
|--------------------|--------------------------------------------------------------|
| AWS IoT Core       | Broker MQTT, autenticação do dispositivo e regra de ingestão |
| Amazon DynamoDB    | Persistência de telemetria e histórico                       |
| AWS Lambda         | Consulta de dados, autenticação e publicação de comandos     |
| Amazon API Gateway | Interface HTTP para o navegador                              |
| Amazon S3          | Armazenamento privado dos arquivos compilados                |
| Amazon CloudFront  | Distribuição do frontend por HTTPS, com OAC                  |
| AWS IAM            | Permissões entre os serviços                                 |
| AWS CloudFormation | Provisionamento e atualização dos recursos                   |
| AWS CDK            | Definição da infraestrutura em TypeScript                    |

## Implantação

A partir de `infrastructure/cdk/`:

``` bash
npm ci
aws sts get-caller-identity
npx cdk ls
```

Em uma conta nova, execute `npx cdk bootstrap` com credenciais autorizadas e a região correta. Revise as permissões necessárias antes de concedê-las. Implante IoT, Database e API nessa ordem, respeitando as dependências. Para a API, forneça os parâmetros `TechnicianPassword` e `TokenSecret` por mecanismo seguro; o segredo deve ter pelo menos 32 caracteres e a senha pelo menos sete. Não grave valores no Git ou no histórico do shell. Configure os certificados IoT e o endpoint da API no frontend, compile e só então implante Hosting.

Para a hospedagem existente:

``` bash
npx cdk synth FloodWatch-Hosting --quiet
npx cdk diff FloodWatch-Hosting
npx cdk deploy FloodWatch-Hosting
```

O asset de hospedagem é `../../frontend/frontend/www` relativo à pasta CDK. S3 privado, OAC, HTTPS, invalidation `/*` e fallback SPA. O deploy não requer alterar a API.

## Dados e API

Tabela `FloodWatchTelemetry`: PK `deviceId`, SK `timestamp` numérico, TTL `expiresAt` de sete dias. Regra IoT:

``` sql
SELECT *, timestamp() AS timestamp, floor(timestamp() / 1000) + 604800 AS expiresAt FROM 'floodwatch/estacao01/telemetry'
```

Endpoint atual: `https://akbp870jth.execute-api.us-east-2.amazonaws.com`.

| Método | Rota                          | Função                                                 |
|--------|-------------------------------|--------------------------------------------------------|
| GET    | `/telemetry/latest`           | Última leitura da estação                              |
| GET    | `/telemetry/history?limit=60` | Histórico em ordem cronológica; limite de 1 a 1000     |
| POST   | `/auth/login`                 | Autenticação com senha; retorna token temporário       |
| POST   | `/commands`                   | Publica `OPEN`, `CLOSE` ou `AUTO`; requer Bearer token |

Uma resposta HTTP 202 indica publicação aceita, não confirmação física da execução. A telemetria posterior informa o estado e o resultado do último comando; não há identificador de correlação por comando.

## Operação e limpeza

Acompanhe CloudFormation, logs Lambda e métricas dos serviços. A hospedagem foi configurada com remoção destrutiva e exclusão automática dos objetos; a tabela também utiliza política destrutiva no protótipo. Não execute `cdk destroy` sem verificar dependências, backups e recursos que devem permanecer. Após a demonstração, revogue certificados descartáveis e revise permissões amplas de bootstrap. Não há garantia de custo zero.
