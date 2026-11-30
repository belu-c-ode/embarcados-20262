#include <Arduino.h>
#include <DHT.h>
#include <ESP32Servo.h>

// ---------------- PINOS ----------------

#define TRIG_PIN 5
#define ECHO_PIN 18
#define DHT_PIN 4
#define BUZZER_PIN 19
#define SERVO_PIN 23

// ---------------- CONFIGURACOES ----------------

#define DHT_TYPE DHT22

const float CHANNEL_HEIGHT = 100.0;

// Limites iniciais de risco
const float ATTENTION_LIMIT = 31.0;
const float CRITICAL_LIMIT = 66.0;

// Histerese para evitar oscilacoes
const float NORMAL_RESET = 27.0;
const float ATTENTION_RESET = 60.0;

// Posicoes do servo
const int SERVO_OPEN = 0;
const int SERVO_CLOSED = 90;

// Intervalos
const unsigned long ULTRASONIC_INTERVAL = 500;
const unsigned long DHT_INTERVAL = 2000;

// ---------------- OBJETOS ----------------

DHT dht(DHT_PIN, DHT_TYPE);
Servo barrier;

// ---------------- ESTADO DO SISTEMA ----------------

enum RiskLevel {
  NORMAL,
  ATTENTION,
  CRITICAL
};

RiskLevel currentRisk = NORMAL;

float distanceCm = -1;
float waterLevel = 0;
float levelPercent = 0;

float temperature = NAN;
float humidity = NAN;

bool buzzerEnabled = true;

unsigned long lastUltrasonicRead = 0;
unsigned long lastDHTRead = 0;
unsigned long lastReport = 0;

// ---------------- SENSOR ULTRASSONICO ----------------

float readDistance() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);

  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  unsigned long duration = pulseIn(ECHO_PIN, HIGH, 30000);

  if (duration == 0) {
    return -1;
  }

  return duration * 0.0343 / 2.0;
}

// ---------------- CALCULO DO NIVEL ----------------

void calculateWaterLevel() {

  if (distanceCm < 0 || distanceCm > CHANNEL_HEIGHT) {
    waterLevel = -1;
    levelPercent = -1;
    return;
  }

  waterLevel = CHANNEL_HEIGHT - distanceCm;

  levelPercent = (waterLevel / CHANNEL_HEIGHT) * 100.0;

  levelPercent = constrain(levelPercent, 0, 100);
}

// ---------------- CLASSIFICACAO DE RISCO ----------------

void updateRiskLevel() {

  if (levelPercent < 0) {
    return;
  }

  switch (currentRisk) {

    case NORMAL:

      if (levelPercent >= CRITICAL_LIMIT) {
        currentRisk = CRITICAL;
      }
      else if (levelPercent >= ATTENTION_LIMIT) {
        currentRisk = ATTENTION;
      }

      break;

    case ATTENTION:

      if (levelPercent >= CRITICAL_LIMIT) {
        currentRisk = CRITICAL;
      }
      else if (levelPercent <= NORMAL_RESET) {
        currentRisk = NORMAL;
      }

      break;

    case CRITICAL:

      if (levelPercent <= ATTENTION_RESET) {
        currentRisk = ATTENTION;
      }

      break;
  }
}

// ---------------- ATUADORES ----------------

void updateActuators() {

  if (currentRisk == CRITICAL) {
    barrier.write(SERVO_CLOSED);
  }
  else {
    barrier.write(SERVO_OPEN);
  }

  // Buzzer ativo nos estados de atencao e critico
  if (buzzerEnabled && currentRisk != NORMAL) {
    digitalWrite(BUZZER_PIN, HIGH);
  }
  else {
    digitalWrite(BUZZER_PIN, LOW);
  }
}

// ---------------- LEITURA DOS SENSORES ----------------

void readSensors() {

  unsigned long now = millis();

  if (now - lastUltrasonicRead >= ULTRASONIC_INTERVAL) {

    lastUltrasonicRead = now;

    distanceCm = readDistance();

    calculateWaterLevel();

    updateRiskLevel();

    updateActuators();
  }

  if (now - lastDHTRead >= DHT_INTERVAL) {

    lastDHTRead = now;

    temperature = dht.readTemperature();
    humidity = dht.readHumidity();
  }
}

// ---------------- MONITORAMENTO SERIAL ----------------

const char* riskToString() {

  switch (currentRisk) {
    case NORMAL:
      return "normal";

    case ATTENTION:
      return "atencao";

    case CRITICAL:
      return "critico";
  }

  return "desconhecido";
}

void printTelemetry() {

  Serial.print("{");

  Serial.print("\"distance_cm\":");
  Serial.print(distanceCm);

  Serial.print(",\"water_level_cm\":");
  Serial.print(waterLevel);

  Serial.print(",\"level_percent\":");
  Serial.print(levelPercent);

  Serial.print(",\"temperature\":");
  Serial.print(temperature);

  Serial.print(",\"humidity\":");
  Serial.print(humidity);

  Serial.print(",\"risk\":\"");
  Serial.print(riskToString());
  Serial.print("\"");

  Serial.println("}");
}

// ---------------- SETUP ----------------

void setup() {

  Serial.begin(115200);

  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(BUZZER_PIN, OUTPUT);

  digitalWrite(TRIG_PIN, LOW);
  digitalWrite(BUZZER_PIN, LOW);

  dht.begin();

  barrier.setPeriodHertz(50);
  barrier.attach(SERVO_PIN, 500, 2400);
  barrier.write(SERVO_OPEN);

  Serial.println("FloodWatch iniciado.");

}

// ---------------- LOOP ----------------

void loop() {

  readSensors();

  updateActuators();

  if (millis() - lastReport >= 1000) {

    lastReport = millis();

    printTelemetry();
  }
}