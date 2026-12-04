# Frontend — FloodWatch

Aplicação Ionic/Angular (NgModules), com Chart.js e estilos SCSS. O navegador acessa diretamente a API HTTP e recebe arquivos estáticos via CloudFront.

| Interface | URL                                           |
|-----------|-----------------------------------------------|
| Pública   | https://d2v7ggl1iajtnf.cloudfront.net         |
| Técnica   | https://d2v7ggl1iajtnf.cloudfront.net/tecnico |

## Desenvolvimento

A partir da raiz do repositório:

``` bash
cd frontend/frontend
npm ci
npx ng serve
```

Use uma versão Node.js compatível com o Angular instalado (Node 24 foi utilizado no desenvolvimento). A CLI Ionic pode ser utilizada quando instalada. Para produção:

``` bash
npx ng build
ls -lh www/index.html
```

A partir de `infrastructure/cdk/`, execute `npx cdk diff FloodWatch-Hosting` e `npx cdk deploy FloodWatch-Hosting`.

## Integração

API atual: `https://akbp870jth.execute-api.us-east-2.amazonaws.com`. As telas consultam telemetria periodicamente; o painel técnico utiliza token Bearer temporário. Não inclua a senha ou o segredo de assinatura no bundle.

| Método | Rota                          | Função                                                 |
|--------|-------------------------------|--------------------------------------------------------|
| GET    | `/telemetry/latest`           | Última leitura da estação                              |
| GET    | `/telemetry/history?limit=60` | Histórico em ordem cronológica; limite de 1 a 1000     |
| POST   | `/auth/login`                 | Autenticação com senha; retorna token temporário       |
| POST   | `/commands`                   | Publica `OPEN`, `CLOSE` ou `AUTO`; requer Bearer token |

Uma resposta HTTP 202 indica publicação aceita, não confirmação física da execução. A telemetria posterior informa o estado e o resultado do último comando; não há identificador de correlação por comando.

## Testes manuais

- [ ] Abrir painel público em rede externa.
- [ ] Conferir atualização e histórico durante alteração do nível no Wokwi.
- [ ] Abrir `/tecnico` diretamente e autenticar.
- [ ] Testar CLOSE, OPEN e AUTO em condição segura.
- [ ] Verificar bloqueio de abertura em condição crítica.
- [ ] Restaurar modo automático e verificar comportamento offline.

O build e a hospedagem foram concluídos; os itens acima são roteiro de validação final, não resultados já comprovados.