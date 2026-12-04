
import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as integrations from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as iam from 'aws-cdk-lib/aws-iam';

import { Construct } from 'constructs';
import * as path from 'path';

interface ApiStackProps extends cdk.StackProps {
  telemetryTable: dynamodb.ITable;
}

export class ApiStack extends cdk.Stack {

  constructor(
    scope: Construct,
    id: string,
    props: ApiStackProps
  ) {
    super(scope, id, props);

    const table = props.telemetryTable;

    // ==========================================
    // PARAMETROS DE AUTENTICACAO
    // ==========================================

    const technicianPassword = new cdk.CfnParameter(
      this,
      'TechnicianPassword',
      {
        type: 'String',
        noEcho: true,
        minLength: 7,
        description: 'Senha de acesso tecnico'
      }
    );

    const tokenSecret = new cdk.CfnParameter(
      this,
      'TokenSecret',
      {
        type: 'String',
        noEcho: true,
        minLength: 32,
        description: 'Chave de assinatura dos tokens'
      }
    );

    // ==========================================
    // CONFIGURACAO COMUM
    // ==========================================

    const commonConfig = {
      runtime: lambda.Runtime.PYTHON_3_12,
      memorySize: 128,
      timeout: cdk.Duration.seconds(10),

      environment: {
        TABLE_NAME: table.tableName,
        DEVICE_ID: 'estacao01'
      }
    };

    // ==========================================
    // LAMBDA: ULTIMA LEITURA
    // ==========================================

    const getLatest = new lambda.Function(
      this,
      'GetLatestTelemetry',
      {
        ...commonConfig,

        handler: 'index.handler',

        code: lambda.Code.fromAsset(
          path.join(__dirname, '../lambda/get-latest')
        )
      }
    );

    // ==========================================
    // LAMBDA: HISTORICO
    // ==========================================

    const getHistory = new lambda.Function(
      this,
      'GetTelemetryHistory',
      {
        ...commonConfig,

        handler: 'index.handler',

        code: lambda.Code.fromAsset(
          path.join(__dirname, '../lambda/get-history')
        )
      }
    );

    table.grant(getLatest, 'dynamodb:Query');
    table.grant(getHistory, 'dynamodb:Query');

    // ==========================================
    // LAMBDA: CONTROLE TECNICO
    // ==========================================

    const commandTopic =
      'floodwatch/estacao01/commands';

    const technician = new lambda.Function(
      this,
      'TechnicianControl',
      {
        runtime: lambda.Runtime.PYTHON_3_12,

        memorySize: 128,

        timeout: cdk.Duration.seconds(15),

        handler: 'index.handler',

        code: lambda.Code.fromAsset(
          path.join(__dirname, '../lambda/technician')
        ),

        environment: {
          DEVICE_ID: 'estacao01',

          COMMAND_TOPIC: commandTopic,

          TECHNICIAN_PASSWORD:
            technicianPassword.valueAsString,

          TOKEN_SECRET:
            tokenSecret.valueAsString,

          TOKEN_EXPIRATION: '3600'
        }
      }
    );

    // Permite publicar exclusivamente no topico
    // de comandos da estacao 01.

    technician.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,

        actions: [
          'iot:Publish'
        ],

        resources: [
          `arn:${this.partition}:iot:${this.region}:${this.account}:topic/${commandTopic}`
        ]
      })
    );

    // ==========================================
    // API GATEWAY
    // ==========================================

    const api = new apigwv2.HttpApi(
      this,
      'FloodWatchApi',
      {
        apiName: 'FloodWatchAPI',

        corsPreflight: {
          allowOrigins: ['*'],

          allowMethods: [
            apigwv2.CorsHttpMethod.GET,
            apigwv2.CorsHttpMethod.POST,
            apigwv2.CorsHttpMethod.OPTIONS
          ],

          allowHeaders: [
            'Content-Type',
            'Authorization'
          ]
        }
      }
    );

    // ==========================================
    // ROTAS PUBLICAS
    // ==========================================

    api.addRoutes({
      path: '/telemetry/latest',

      methods: [
        apigwv2.HttpMethod.GET
      ],

      integration:
        new integrations.HttpLambdaIntegration(
          'LatestIntegration',
          getLatest
        )
    });

    api.addRoutes({
      path: '/telemetry/history',

      methods: [
        apigwv2.HttpMethod.GET
      ],

      integration:
        new integrations.HttpLambdaIntegration(
          'HistoryIntegration',
          getHistory
        )
    });

    // ==========================================
    // ROTAS TECNICAS
    // ==========================================

    const technicianIntegration =
      new integrations.HttpLambdaIntegration(
        'TechnicianIntegration',
        technician
      );

    api.addRoutes({
      path: '/auth/login',

      methods: [
        apigwv2.HttpMethod.POST
      ],

      integration: technicianIntegration
    });

    api.addRoutes({
      path: '/commands',

      methods: [
        apigwv2.HttpMethod.POST
      ],

      integration: technicianIntegration
    });

    // ==========================================
    // LIMITES DE REQUISICOES
    // ==========================================

    // ==========================================
    // LIMITES DE REQUISICOES
    // ==========================================

    // ==========================================
    // OUTPUTS
    // ==========================================

    new cdk.CfnOutput(this, 'ApiUrl', {
      value: api.apiEndpoint
    });

    new cdk.CfnOutput(this, 'LoginEndpoint', {
      value: `${api.apiEndpoint}/auth/login`
    });

    new cdk.CfnOutput(this, 'CommandsEndpoint', {
      value: `${api.apiEndpoint}/commands`
    });
  }
}