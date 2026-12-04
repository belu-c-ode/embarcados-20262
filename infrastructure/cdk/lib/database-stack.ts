
import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as iot from 'aws-cdk-lib/aws-iot';
import { Construct } from 'constructs';

export class DatabaseStack extends cdk.Stack {

  public readonly telemetryTable: dynamodb.Table;

  constructor(
    scope: Construct,
    id: string,
    props?: cdk.StackProps
  ) {
    super(scope, id, props);

    // Tabela DynamoDB
    this.telemetryTable = new dynamodb.Table(
      this,
      'TelemetryTable',
      {
        tableName: 'FloodWatchTelemetry',

        partitionKey: {
          name: 'deviceId',
          type: dynamodb.AttributeType.STRING
        },

        sortKey: {
          name: 'timestamp',
          type: dynamodb.AttributeType.NUMBER
        },

        billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,

        timeToLiveAttribute: 'expiresAt',

        removalPolicy: cdk.RemovalPolicy.DESTROY
      }
    );

    // Role utilizada pelo IoT Core
    const iotRole = new iam.Role(
      this,
      'IoTRuleRole',
      {
        assumedBy: new iam.ServicePrincipal(
          'iot.amazonaws.com'
        )
      }
    );

    // Permissao restrita a escrita na tabela
    const writePolicy = new iam.Policy(
      this,
      'IoTWritePolicy',
      {
        statements: [
          new iam.PolicyStatement({
            actions: ['dynamodb:PutItem'],
            resources: [this.telemetryTable.tableArn]
          })
        ]
      }
    );

    iotRole.attachInlinePolicy(writePolicy);

    // Regra de ingestao da telemetria
    const rule = new iot.CfnTopicRule(
      this,
      'TelemetryRule',
      {
        ruleName: 'FloodWatchTelemetryRule',

        topicRulePayload: {

          sql: `
            SELECT *,
              timestamp() AS timestamp,
              floor(timestamp() / 1000) + 604800 AS expiresAt
            FROM 'floodwatch/estacao01/telemetry'
          `.trim(),

          awsIotSqlVersion: '2016-03-23',

          ruleDisabled: false,

          actions: [
            {
              dynamoDBv2: {
                roleArn: iotRole.roleArn,

                putItem: {
                  tableName: this.telemetryTable.tableName
                }
              }
            }
          ]
        }
      }
    );

    rule.node.addDependency(writePolicy);

    new cdk.CfnOutput(this, 'TableName', {
      value: this.telemetryTable.tableName
    });

    new cdk.CfnOutput(this, 'TableArn', {
      value: this.telemetryTable.tableArn
    });

    new cdk.CfnOutput(this, 'IoTRuleName', {
      value: rule.ref
    });
  }
}