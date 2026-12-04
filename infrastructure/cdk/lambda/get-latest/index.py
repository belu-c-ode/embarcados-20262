
import json
import os
import boto3

from decimal import Decimal
from boto3.dynamodb.conditions import Key

dynamodb = boto3.resource('dynamodb')
table = dynamodb.Table(os.environ['TABLE_NAME'])

DEVICE_ID = os.environ['DEVICE_ID']


def serialize(value):
    if isinstance(value, Decimal):
        if value % 1 == 0:
            return int(value)
        return float(value)

    raise TypeError("Unsupported type")


def handler(event, context):

    try:
        response = table.query(
            KeyConditionExpression=Key(
                'deviceId'
            ).eq(DEVICE_ID),

            ScanIndexForward=False,
            Limit=1
        )

        items = response.get('Items', [])

        if not items:
            return {
                'statusCode': 404,
                'body': json.dumps({
                    'message': 'Nenhuma leitura encontrada'
                })
            }

        return {
            'statusCode': 200,
            'headers': {
                'Content-Type': 'application/json'
            },
            'body': json.dumps(
                items[0],
                default=serialize
            )
        }

    except Exception as error:

        print(str(error))

        return {
            'statusCode': 500,
            'body': json.dumps({
                'message': 'Erro interno'
            })
        }