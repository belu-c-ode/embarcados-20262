import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';
import * as path from 'path';

export class HostingStack extends cdk.Stack {

  constructor(
    scope: Construct,
    id: string,
    props?: cdk.StackProps
  ) {
    super(scope, id, props);

    // ==========================================
    // BUCKET PRIVADO
    // ==========================================

    const websiteBucket = new s3.Bucket(
      this,
      'WebsiteBucket',
      {
        blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,

        encryption: s3.BucketEncryption.S3_MANAGED,

        enforceSSL: true,

        removalPolicy: cdk.RemovalPolicy.DESTROY,

        autoDeleteObjects: true
      }
    );

    // ==========================================
    // DISTRIBUIÇÃO CLOUDFRONT
    // ==========================================

    const distribution = new cloudfront.Distribution(
      this,
      'WebsiteDistribution',
      {
        defaultRootObject: 'index.html',

        defaultBehavior: {

          origin: origins.S3BucketOrigin.withOriginAccessControl(
            websiteBucket
          ),

          viewerProtocolPolicy:
            cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,

          cachePolicy:
            cloudfront.CachePolicy.CACHING_OPTIMIZED,

          compress: true
        },

        priceClass: cloudfront.PriceClass.PRICE_CLASS_100,

        errorResponses: [
          {
            httpStatus: 403,
            responseHttpStatus: 200,
            responsePagePath: '/index.html',
            ttl: cdk.Duration.seconds(0)
          },
          {
            httpStatus: 404,
            responseHttpStatus: 200,
            responsePagePath: '/index.html',
            ttl: cdk.Duration.seconds(0)
          }
        ]
      }
    );

    // ==========================================
    // PUBLICAÇÃO DO FRONTEND
    // ==========================================

    new s3deploy.BucketDeployment(
      this,
      'DeployFrontend',
      {
        sources: [
          s3deploy.Source.asset(
            path.resolve(
              __dirname,
              '../../../frontend/frontend/www'
            )
          )
        ],

        destinationBucket: websiteBucket,

        distribution: distribution,

        distributionPaths: ['/*']
      }
    );

    // ==========================================
    // OUTPUTS
    // ==========================================

    new cdk.CfnOutput(this, 'WebsiteURL', {
      value: `https://${distribution.distributionDomainName}`,
      description: 'Endereco publico do FloodWatch'
    });

    new cdk.CfnOutput(this, 'WebsiteBucketName', {
      value: websiteBucket.bucketName
    });
  }
}