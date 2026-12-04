
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { IotStack } from '../lib/cdk-stack';

describe('FloodWatch IoT Stack', () => {

  const app = new cdk.App();

  const stack = new IotStack(app, 'TestIotStack', {
    env: {
      account: '123456789012',
      region: 'us-east-2'
    }
  });

  const template = Template.fromStack(stack);

  test('Creates one IoT Thing', () => {
    template.resourceCountIs('AWS::IoT::Thing', 1);
  });

  test('Creates one IoT Policy', () => {
    template.resourceCountIs('AWS::IoT::Policy', 1);
  });

  test('Creates the correct station', () => {
    template.hasResourceProperties('AWS::IoT::Thing', {
      ThingName: 'estacao01'
    });
  });

  test('Creates the correct IoT policy', () => {
    template.hasResourceProperties('AWS::IoT::Policy', {
      PolicyName: 'FloodWatchDevicePolicy'
    });
  });

});
