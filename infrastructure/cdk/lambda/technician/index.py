
import os
import json
import time
import hmac
import hashlib
import base64
import secrets

import boto3


# ==========================================
# CONFIGURACOES
# ==========================================

DEVICE_ID = os.environ["DEVICE_ID"]

COMMAND_TOPIC = os.environ["COMMAND_TOPIC"]

TECHNICIAN_PASSWORD = os.environ["TECHNICIAN_PASSWORD"]

TOKEN_SECRET = os.environ["TOKEN_SECRET"].encode("utf-8")

TOKEN_EXPIRATION = int(
    os.environ.get("TOKEN_EXPIRATION", "3600")
)

ALLOWED_COMMANDS = {
    "OPEN",
    "CLOSE",
    "AUTO"
}

iot_client = None


# ==========================================
# RESPOSTAS HTTP
# ==========================================

def response(status_code, body):

    return {
        "statusCode": status_code,

        "headers": {
            "Content-Type": "application/json",
            "Cache-Control": "no-store"
        },

        "body": json.dumps(
            body,
            ensure_ascii=False
        )
    }


# ==========================================
# LEITURA DO BODY
# ==========================================

def parse_body(event):

    try:

        body = event.get("body") or "{}"

        if event.get("isBase64Encoded"):

            body = base64.b64decode(body).decode(
                "utf-8"
            )

        data = json.loads(body)

        if not isinstance(data, dict):
            return None

        return data

    except (
        ValueError,
        TypeError,
        UnicodeError
    ):
        return None


# ==========================================
# CODIFICACAO BASE64
# ==========================================

def encode_base64(data):

    return base64.urlsafe_b64encode(
        data
    ).decode("utf-8").rstrip("=")


def decode_base64(data):

    padding = "=" * (-len(data) % 4)

    return base64.urlsafe_b64decode(
        data + padding
    )


# ==========================================
# ASSINATURA DO TOKEN
# ==========================================

def sign_token(payload):

    signature = hmac.new(
        TOKEN_SECRET,
        payload.encode("utf-8"),
        hashlib.sha256
    ).digest()

    return encode_base64(signature)


# ==========================================
# GERACAO DO TOKEN
# ==========================================

def create_token():

    now = int(time.time())

    claims = {
        "role": "technician",

        "iat": now,

        "exp": now + TOKEN_EXPIRATION,

        "nonce": secrets.token_hex(16)
    }

    payload = encode_base64(
        json.dumps(
            claims,
            separators=(",", ":")
        ).encode("utf-8")
    )

    signature = sign_token(payload)

    return f"{payload}.{signature}"


# ==========================================
# VALIDACAO DO TOKEN
# ==========================================

def validate_token(token):

    if not isinstance(token, str):
        return False

    if len(token) > 2048:
        return False

    try:

        payload, signature = token.split(".")

        expected_signature = sign_token(payload)

        if not hmac.compare_digest(
            signature.encode("utf-8"),
            expected_signature.encode("utf-8")
        ):
            return False

        claims = json.loads(
            decode_base64(payload)
        )

        if not isinstance(claims, dict):
            return False

        if claims.get("role") != "technician":
            return False

        expiration = claims.get("exp")

        if not isinstance(expiration, int):
            return False

        if expiration <= int(time.time()):
            return False

        return True

    except (
        ValueError,
        TypeError,
        UnicodeError
    ):
        return False


# ==========================================
# AUTENTICACAO
# ==========================================

def login(event):

    body = parse_body(event)

    if body is None:

        return response(400, {
            "error": "invalid_body"
        })

    password = body.get("password")

    if not isinstance(password, str):

        return response(400, {
            "error": "password_required"
        })

    if len(password) > 256:

        return response(400, {
            "error": "invalid_password"
        })

    authenticated = hmac.compare_digest(
        password.encode("utf-8"),
        TECHNICIAN_PASSWORD.encode("utf-8")
    )

    if not authenticated:

        return response(401, {
            "error": "invalid_credentials",

            "message": "Senha incorreta."
        })

    token = create_token()

    return response(200, {
        "authenticated": True,

        "token": token,

        "tokenType": "Bearer",

        "expiresIn": TOKEN_EXPIRATION
    })


# ==========================================
# VALIDACAO DO HEADER AUTHORIZATION
# ==========================================

def is_authenticated(event):

    headers = event.get("headers") or {}

    headers = {
        key.lower(): value
        for key, value in headers.items()
    }

    authorization = headers.get(
        "authorization", ""
    )

    if not isinstance(authorization, str):
        return False

    parts = authorization.split()

    if len(parts) != 2:
        return False

    if parts[0].lower() != "bearer":
        return False

    return validate_token(parts[1])


# ==========================================
# CLIENTE AWS IOT
# ==========================================

def get_iot_client():

    global iot_client

    if iot_client is None:

        iot_client = boto3.client(
            "iot-data"
        )

    return iot_client


# ==========================================
# ENVIO DE COMANDOS
# ==========================================

def send_command(event):

    if not is_authenticated(event):

        return response(401, {
            "error": "unauthorized",

            "message": "Sessao invalida ou expirada."
        })

    body = parse_body(event)

    if body is None:

        return response(400, {
            "error": "invalid_body"
        })

    command = body.get("command")

    if not isinstance(command, str):

        return response(400, {
            "error": "command_required"
        })

    command = command.strip().upper()

    if command not in ALLOWED_COMMANDS:

        return response(400, {
            "error": "invalid_command",

            "allowedCommands": sorted(
                ALLOWED_COMMANDS
            )
        })

    try:

        client = get_iot_client()

        client.publish(
            topic=COMMAND_TOPIC,

            qos=1,

            retain=False,

            payload=command.encode("utf-8")
        )

        print(
            f"Comando publicado: {command} "
            f"para {DEVICE_ID}"
        )

        return response(202, {
            "accepted": True,

            "deviceId": DEVICE_ID,

            "command": command,

            "status": "published",

            "message":
                "Comando publicado. "
                "Aguarde a telemetria do dispositivo."
        })

    except Exception as error:

        print(
            "Erro ao publicar comando:",
            type(error).__name__,
            str(error)
        )

        return response(502, {
            "error": "iot_publish_failed",

            "message":
                "Nao foi possivel publicar o comando."
        })


# ==========================================
# HANDLER PRINCIPAL
# ==========================================

def handler(event, context):

    route_key = event.get("routeKey", "")

    if route_key == "POST /auth/login":

        return login(event)

    if route_key == "POST /commands":

        return send_command(event)

    return response(404, {
        "error": "route_not_found"
    })