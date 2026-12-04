
import * as cdk from 'aws-cdk-lib';
import * as iot from 'aws-cdk-lib/aws-iot';
import { Construct } from 'constructs';

export class IotStack extends cdk.Stack {

  constructor(
    scope: Construct,
    id: string,
    props?: cdk.StackProps
  ) {
    super(scope, id, props);

    // Identidade da estacao
    const deviceId = 'estacao01';
    const topicPrefix = `floodwatch/${deviceId}`;

    // Geracao de ARNs conforme conta e regiao
    const iotArn = (resource: string) =>
      `arn:${this.partition}:iot:${this.region}:${this.account}:${resource}`;

    // ---------------- IOT THING ----------------

    const thing = new iot.CfnThing(
      this,
      'FloodWatchThing',
      {
        thingName: deviceId,

        attributePayload: {
          attributes: {
            project: 'FloodWatch',
            deviceType: 'ESP32',
            environment: 'simulation'
          }
        }
      }
    );

    // ---------------- IOT POLICY ----------------

    const policy = new iot.CfnPolicy(
      this,
      'FloodWatchPolicy',
      {
        policyName: 'FloodWatchDevicePolicy',

        policyDocument: {
          Version: '2012-10-17',

          Statement: [

            // Permitir conexao da estacao
            {
              Effect: 'Allow',
              Action: ['iot:Connect'],
              Resource: [
                iotArn(`client/${deviceId}`)
              ]
            },

            // Permitir envio de dados
            {
              Effect: 'Allow',
              Action: ['iot:Publish'],
              Resource: [
                iotArn(`topic/${topicPrefix}/telemetry`),
                iotArn(`topic/${topicPrefix}/status`)
              ]
            },

            // Permitir inscricao em comandos
            {
              Effect: 'Allow',
              Action: ['iot:Subscribe'],
              Resource: [
                iotArn(`topicfilter/${topicPrefix}/commands`),
                iotArn(`topicfilter/${topicPrefix}/config`)
              ]
            },

            // Permitir recebimento de comandos
            {
              Effect: 'Allow',
              Action: ['iot:Receive'],
              Resource: [
                iotArn(`topic/${topicPrefix}/commands`),
                iotArn(`topic/${topicPrefix}/config`)
              ]
            }
          ]
        }
      }
    );

    // ---------------- OUTPUTS ----------------

    new cdk.CfnOutput(this, 'ThingName', {
      value: thing.ref,
      description: 'Identidade da estacao FloodWatch'
    });

    new cdk.CfnOutput(this, 'PolicyName', {
      value: policy.ref,
      description: 'Politica MQTT da estacao'
    });

    new cdk.CfnOutput(this, 'TelemetryTopic', {
      value: `${topicPrefix}/telemetry`
    });

    new cdk.CfnOutput(this, 'StatusTopic', {
      value: `${topicPrefix}/status`
    });

    new cdk.CfnOutput(this, 'CommandsTopic', {
      value: `${topicPrefix}/commands`
    });

    new cdk.CfnOutput(this, 'ConfigTopic', {
      value: `${topicPrefix}/config`
    });

    new cdk.CfnOutput(this, 'DeploymentRegion', {
      value: this.region
    });
  }
}