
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

    params = event.get(
        'queryStringParameters'
    ) or {}

    try:
        limit = int(params.get('limit', 60))

        if not 1 <= limit <= 1000:
            raise ValueError()

    except (ValueError, TypeError):

        return {
            'statusCode': 400,
            'body': json.dumps({
                'message': 'Limit deve estar entre 1 e 1000'
            })
        }

    try:
        items = []

        query = {
            'KeyConditionExpression': Key(
                'deviceId'
            ).eq(DEVICE_ID),

            'ScanIndexForward': False,
            'Limit': limit
        }

        while len(items) < limit:

            query['Limit'] = limit - len(items)

            response = table.query(**query)

            items.extend(
                response.get('Items', [])
            )

            last_key = response.get(
                'LastEvaluatedKey'
            )

            if not last_key:
                break

            query['ExclusiveStartKey'] = last_key

        items.reverse()

        return {
            'statusCode': 200,

            'headers': {
                'Content-Type': 'application/json'
            },

            'body': json.dumps({
                'deviceId': DEVICE_ID,
                'count': len(items),
                'items': items
            }, default=serialize)
        }

    except Exception as error:

        print(str(error))

        return {
            'statusCode': 500,
            'body': json.dumps({
                'message': 'Erro interno'
            })
        }