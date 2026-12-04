#!/usr/bin/env node

import * as cdk from 'aws-cdk-lib';

import { IotStack } from '../lib/cdk-stack';
import { DatabaseStack } from '../lib/database-stack';

import { ApiStack } from '../lib/api-stack';

import { HostingStack } from '../lib/hosting-stack';

const app = new cdk.App();

const environment: cdk.Environment = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: 'us-east-2'
};

const iotStack = new IotStack(
  app,
  'FloodWatch-IoT',
  {
    env: environment,
    description: 'FloodWatch - AWS IoT Core Infrastructure'
  }
);

const databaseStack = new DatabaseStack(
  app,
  'FloodWatch-Database',
  {
    env: environment,
    description: 'FloodWatch - Telemetry Database'
  }
);

databaseStack.addDependency(iotStack);

const apiStack = new ApiStack(
  app,
  'FloodWatch-API',
  {
    env: environment,

    description: 'FloodWatch - Serverless API',

    telemetryTable: databaseStack.telemetryTable
  }
);

apiStack.addDependency(databaseStack);

cdk.Tags.of(app).add('Project', 'FloodWatch');
cdk.Tags.of(app).add('Environment', 'Academic');
cdk.Tags.of(app).add('ManagedBy', 'AWS-CDK');

new HostingStack(
  app,
  'FloodWatch-Hosting',
  {
    env: environment,
    description: 'FloodWatch - Frontend Hosting'
  }
);