/*
  Chicken Gate Sensor  (firmware v4: + MQTT over TLS to the cloud, for The Hen House web app)
  ESP32 + AS7343 (I2C) + 2x IR break-beam sensors + door reed switch

  What is new in v4 (everything from v3 is kept):
    - Connects OUT to the MQTT broker (EMQX Cloud) over TLS on port 8883 as user "board",
      checking the broker's certificate. Publishes status, the recent log and online/offline
      for the web app at https://domfieldhouse.github.io/chicken-gate/ (protocol: docs/MQTT.md).
    - Takes two commands from the app (fix the hen count, flock size), but only after checking
      them: valid JSON, known keys only, whole numbers in range, at most 10 a minute.
      Every command gets a reply on the "ack" topic; refused ones are logged as CMD_REJECTED.
    - Passwords live in secrets.h (not in this file, not on GitHub).
    - All HTTPS (ntfy alerts, sunset time) now checks certificates too (certs.h).
    - The board accepts no incoming connections: the local web page is off unless
      LOCAL_WEB is set to 1 below (or WiFi fails and it falls back to its own hotspot).
    - Logs a DUSK event when the light first falls below the bedtime level each evening.

  Libraries (Arduino Library Manager):
    - "SparkFun AS7343 Arduino Library"
    - "PubSubClient" by Nick O'Leary
    - "ArduinoJson" by Benoit Blanchon (version 7)
  Board: ESP32 Dev Module (esp32 core 2.x or 3.x)

  Wiring: unchanged from v3.
    AS7343  VIN->3V3  GND->GND  SDA->GPIO21  SCL->GPIO22
    Beam OUTER (outside side of pop-hole) receiver signal -> GPIO26
    Beam INNER (coop side of pop-hole)    receiver signal -> GPIO27
    Door reed switch: one wire -> GPIO33, other -> GND (shut = LOW).

  Files logged to flash: /light.csv and /events.csv as in v3.
*/

#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <LittleFS.h>
#include <Wire.h>
#include <time.h>
#include <sys/time.h>
#include <SparkFun_AS7343.h>
#include "secrets.h"   // WIFI_SSID, WIFI_PASS, MQTT_PASS, NTFY_TOPIC, AP_PASS  (copy secrets.example.h)
#include "certs.h"     // public root certificates (not secret)

// ======================= CONFIG =======================
const char* MQTT_HOST   = "dafc1913.aka.eu-central-1.emqxsl.com";
const uint16_t MQTT_PORT = 8883;
const char* MQTT_USER   = "board";
const char* BASE_TOPIC  = "chickengate/coop1";
#define LOCAL_WEB 0                     // 1 = also serve the v3 web page on the home WiFi (accepts incoming connections)

const char* LAT         = "52.2053";    // coop latitude (approximate)
const char* LNG         = "0.1192";     // coop longitude (approximate)
int   FLOCK_SIZE        = 3;            // can also be changed from the app
float DUSK_LEVEL        = 0.2;          // vis_norm "dark" threshold
const int FLOCK_MAX     = 12;
const int PIN_OUTER     = 26;
const int PIN_INNER     = 27;
const int PIN_DOOR      = 33;           // reed switch to GND (internal pull-up used)
const int DOOR_SHUT_LEVEL = LOW;
const uint32_t DOOR_DEBOUNCE_MS = 50;
const int DOOR_OPEN_ALERT_MIN   = 20;
const uint32_t LIGHT_PERIOD_MS = 30000;
const uint32_t CLEAR_HOLD_MS   = 1500;
const uint32_t BLOCKED_MS      = 60000;
const char* FW_VERSION = "v4";
const int LATE_ALERT_MIN       = 45;
const char* TZ_UK = "GMT0BST,M3.5.0/1,M10.5.0";
const int LOG_KEEP             = 20;    // events kept in the retained "log" topic
const int MAX_CMDS_PER_MIN     = 10;
// ======================================================

SfeAS7343ArdI2C spec;
WebServer server(80);
WiFiClientSecure mqttNet;
PubSubClient mqtt(mqttNet);
bool webOn = false;

// ---------- beam ISR ring buffer ----------
struct Edge { uint32_t ms; uint8_t sensor; uint8_t broken; };
volatile Edge edgeBuf[128];
volatile uint8_t edgeHead = 0, edgeTail = 0;

void IRAM_ATTR pushEdge(uint8_t sensor, int pin) {
  uint8_t next = (edgeHead + 1) & 127;
  if (next == edgeTail) return;
  edgeBuf[edgeHead].ms = millis();
  edgeBuf[edgeHead].sensor = sensor;
  edgeBuf[edgeHead].broken = (digitalRead(pin) == LOW);
  edgeHead = next;
}
void IRAM_ATTR isrOuter() { pushEdge('O', PIN_OUTER); }
void IRAM_ATTR isrInner() { pushEdge('I', PIN_INNER); }

// ---------- state ----------
bool outerBroken = false, innerBroken = false;
struct Pass { bool active; char first; char lastClear; uint32_t start; uint32_t lastEdge; int edges; bool blockedLogged; } pass = {};
int inside = 0, totalIn = 0, totalOut = 0, totalAbort = 0;
String lastPass = "-";

const float GAINX[] = {0.5,1,2,4,8,16,32,64,128,256,512,1024,2048};
int gainIdx = 6;
const uint16_t FULL_SCALE = 60000;
uint16_t ch[ksfAS7343NumChannels];
float visNorm = -1, blueRed = -1;
bool sensorOK = false;

int sunsetMin = -1, civilEndMin = -1, sunDay = -1;
String sunsetStr = "?", civilStr = "?";
bool notifiedAllIn = false, notifiedLate = false, duskLogged = false;

bool doorShut = false, doorRaw = false;
uint32_t doorRawChangedMs = 0, doorChangedMs = 0, doorOpenAllInSinceMs = 0;
bool notifiedDoorOpen = false;
uint32_t lastLight = 0;
bool timeValid = false;
bool apMode = false;

// ---------- MQTT state ----------
String logRing[LOG_KEEP];               // JSON objects, logRing[0] = newest
int logCount = 0;
bool logDirty = false, statusDirty = true;
uint32_t lastStatusPub = 0, lastMqttTry = 0;
uint32_t cmdTimes[MAX_CMDS_PER_MIN] = {0};
char cmdBuf[257];                       // incoming command, copied out of the MQTT buffer
volatile bool cmdPending = false;
size_t cmdLen = 0;
bool cmdTooLong = false;

void publishAll();
void publishStatus();
void publishLog();

String topic(const char* leaf) { return String(BASE_TOPIC) + "/" + leaf; }

// ---------- time helpers ----------
uint64_t nowEpochMs() {
  struct timeval tv; gettimeofday(&tv, nullptr);
  return (uint64_t)tv.tv_sec * 1000ULL + tv.tv_usec / 1000;
}
String fmtTime(uint64_t epochMs) {
  time_t s = epochMs / 1000; struct tm t; localtime_r(&s, &t);
  char b[32]; snprintf(b, sizeof(b), "%04d-%02d-%02d %02d:%02d:%02d.%03d",
    t.tm_year + 1900, t.tm_mon + 1, t.tm_mday, t.tm_hour, t.tm_min, t.tm_sec, (int)(epochMs % 1000));
  return String(b);
}
uint64_t msToEpoch(uint32_t ms) { return nowEpochMs() - (uint64_t)(millis() - ms); }
int nowMinOfDay() { time_t s = time(nullptr); struct tm t; localtime_r(&s, &t); return t.tm_hour * 60 + t.tm_min; }
int nowDay()      { time_t s = time(nullptr); struct tm t; localtime_r(&s, &t); return t.tm_yday; }

// ---------- logging ----------
void appendLine(const char* path, const String& line, const char* header) {
  bool exists = LittleFS.exists(path);
  File f = LittleFS.open(path, "a");
  if (!f) return;
  if (!exists) f.println(header);
  f.println(line);
  f.close();
}
void logEvent(uint32_t ms, const String& type, const String& detail0) {
  String detail = detail0; detail.replace(",", ";");
  String when = fmtTime(msToEpoch(ms));
  String line = when + "," + String(ms) + "," + type + "," + detail + "," + String(inside);
  appendLine("/events.csv", line, "time,ms,type,detail,inside");
  Serial.println("EVT " + line);

  if (type == "BEAM") return;            // raw beam edges stay on the board (too chatty for the app)
  JsonDocument d;
  d["time"] = timeValid ? when : String("");
  d["type"] = type;
  d["detail"] = detail;
  d["inside"] = inside;
  String js; serializeJson(d, js);
  for (int i = LOG_KEEP - 1; i > 0; i--) logRing[i] = logRing[i - 1];
  logRing[0] = js;
  if (logCount < LOG_KEEP) logCount++;
  logDirty = true;
  statusDirty = true;
}

// ---------- notifications (HTTPS with certificate check) ----------
void notify(const String& msg) {
  if (apMode || WiFi.status() != WL_CONNECTED) { logEvent(millis(), "NOTIFY_FAIL", msg); return; }
  WiFiClientSecure c; c.setCACert(WEB_ROOT_CA);
  HTTPClient h;
  h.begin(c, String("https://ntfy.sh/") + NTFY_TOPIC);
  h.addHeader("Title", "Chicken coop");
  h.addHeader("Tags", "chicken");
  int code = h.POST(msg);
  h.end();
  logEvent(millis(), code == 200 ? "NOTIFY" : "NOTIFY_FAIL", msg + " (http " + String(code) + ")");
}

// ---------- sunset API ----------
int extractMin(const String& body, const char* key, String& out) {
  String k = String("\"") + key + "\":\"";
  int i = body.indexOf(k);
  if (i < 0) return -1;
  i += k.length();
  out = body.substring(i + 11, i + 16);
  return body.substring(i + 11, i + 13).toInt() * 60 + body.substring(i + 14, i + 16).toInt();
}
void fetchSunset() {
  if (apMode || WiFi.status() != WL_CONNECTED) return;
  WiFiClientSecure c; c.setCACert(WEB_ROOT_CA);
  HTTPClient h;
  String url = String("https://api.sunrise-sunset.org/json?lat=") + LAT + "&lng=" + LNG +
               "&formatted=0&tzid=Europe/London";
  h.begin(c, url);
  int code = h.GET();
  if (code == 200) {
    String body = h.getString();
    sunsetMin   = extractMin(body, "sunset", sunsetStr);
    civilEndMin = extractMin(body, "civil_twilight_end", civilStr);
    sunDay = nowDay();
    logEvent(millis(), "SUN", "sunset " + sunsetStr + " civil_end " + civilStr);
  } else {
    sunDay = nowDay();                   // don't retry every 30 s; dusk still comes from the light sensor
    logEvent(millis(), "SUN_FAIL", String(code));
  }
  h.end();
}

// ---------- light sensor ----------
void writeReg8(uint8_t reg, uint8_t v) {
  Wire.beginTransmission(kAS7343Addr); Wire.write(reg); Wire.write(v); Wire.endTransmission();
}
bool setupSpectral() {
  if (!spec.begin()) return false;
  if (!spec.powerOn()) return false;
  spec.setAutoSmux(AUTOSMUX_18_CHANNELS);
  spec.setRegisterBank(REG_BANK_0);
  writeReg8(0x81, 99);
  writeReg8(0xD4, 599 & 0xFF);
  writeReg8(0xD5, 599 >> 8);
  spec.setAgain((sfe_as7343_again_t)gainIdx);
  spec.ledOff();
  return spec.enableSpectralMeasurement();
}
uint16_t maxChannel() {
  uint16_t m = 0;
  for (int i = 0; i < ksfAS7343NumChannels; i++) {
    if (i == CH_FD_1 || i == CH_FD_2 || i == CH_FD_3) continue;
    if (ch[i] > m) m = ch[i];
  }
  return m;
}
void readLight() {
  if (!sensorOK) return;
  for (int tries = 0; tries < 5; tries++) {
    delay(600);
    if (!spec.readSpectraDataFromSensor()) return;
    spec.getData(ch);
    uint16_t m = maxChannel();
    if (m > FULL_SCALE * 0.9 && gainIdx > 0)        gainIdx--;
    else if (m < FULL_SCALE * 0.05 && gainIdx < 12) gainIdx++;
    else break;
    spec.setAgain((sfe_as7343_again_t)gainIdx);
  }
  float g = GAINX[gainIdx];
  visNorm = (ch[CH_VIS_1] + ch[CH_VIS_2] + ch[CH_VIS_3]) / 3.0 / g;
  blueRed = ch[CH_RED_F7_690NM] > 0 ? (float)ch[CH_BLUE_FZ_450NM] / ch[CH_RED_F7_690NM] : -1;

  String line = fmtTime(nowEpochMs()) + "," + String(millis()) + "," + String(g, 1);
  for (int i = 0; i < ksfAS7343NumChannels; i++) line += "," + String(ch[i]);
  line += "," + String(visNorm, 4) + "," + String(blueRed, 4);
  appendLine("/light.csv", line,
    "time,ms,gain,F_450,F_555,F_600,NIR_855,VIS1,FD1,F2_425,F3_475,F4_515,F6_640,VIS2,FD2,"
    "F1_405,F7_690,F8_745,F5_550,VIS3,FD3,vis_norm,blue_red");
  Serial.println("LIGHT " + line);
}

// ---------- pass logic (unchanged from v3) ----------
void handleEdge(const Edge& e) {
  bool* s = (e.sensor == 'O') ? &outerBroken : &innerBroken;
  if (*s == (bool)e.broken) return;
  *s = e.broken;
  logEvent(e.ms, "BEAM", String((char)e.sensor) + (e.broken ? "_BROKEN" : "_CLEAR"));
  if (e.broken && !pass.active) { pass = {true, (char)e.sensor, 0, e.ms, e.ms, 0, false}; }
  if (!e.broken) pass.lastClear = e.sensor;
  pass.lastEdge = e.ms; pass.edges++;
  statusDirty = true;
}
void checkPassDone() {
  if (pass.active && (outerBroken || innerBroken) && !pass.blockedLogged && millis() - pass.lastEdge > BLOCKED_MS) {
    logEvent(millis(), "BLOCKED", String("O=") + (outerBroken ? "BROKEN" : "ok") + " I=" + (innerBroken ? "BROKEN" : "ok"));
    pass.blockedLogged = true;
  }
  if (!pass.active || outerBroken || innerBroken) return;
  if (millis() - pass.lastEdge < CLEAR_HOLD_MS) return;
  String dir;
  if (pass.first == 'O' && pass.lastClear == 'I')      { dir = "IN";  inside++; totalIn++; }
  else if (pass.first == 'I' && pass.lastClear == 'O') { dir = "OUT"; inside--; totalOut++; }
  else                                                 { dir = "ABORT"; totalAbort++; }
  uint32_t dur = pass.lastEdge - pass.start;
  lastPass = dir + " @ " + fmtTime(msToEpoch(pass.lastEdge)).substring(11, 19);
  logEvent(pass.lastEdge, "PASS", dir + " dur_ms=" + String(dur) + " edges=" + String(pass.edges));
  pass.active = false;
}

// ---------- door sensor ----------
bool readDoorRaw() { return digitalRead(PIN_DOOR) == DOOR_SHUT_LEVEL; }

void checkDoor() {
  bool r = readDoorRaw();
  if (r != doorRaw) { doorRaw = r; doorRawChangedMs = millis(); }
  if (doorRaw != doorShut && millis() - doorRawChangedMs >= DOOR_DEBOUNCE_MS) {
    doorShut = doorRaw;
    doorChangedMs = millis();
    logEvent(doorRawChangedMs, "DOOR", doorShut ? "SHUT" : "OPEN");
    if (doorShut) {
      doorOpenAllInSinceMs = 0;
      if (timeValid && nowMinOfDay() > 14 * 60) {
        if (inside >= FLOCK_SIZE) notify("Door shut with all " + String(inside) + " hens inside. Goodnight!");
        else notify("Door shut, but only " + String(inside) + "/" + String(FLOCK_SIZE) + " hens are inside!");
      }
    }
  }
}

// ---------- alert logic ----------
void checkAlerts() {
  if (!timeValid) return;
  int m = nowMinOfDay();
  if (m >= 12 * 60 && m < 12 * 60 + 2) { notifiedAllIn = notifiedLate = notifiedDoorOpen = duskLogged = false; }
  if (sunDay != nowDay() && m > 1) fetchSunset();
  if (!duskLogged && visNorm >= 0 && visNorm < DUSK_LEVEL && m > 14 * 60) {
    logEvent(millis(), "DUSK", String(visNorm, 2));
    duskLogged = true;
  }
  bool dusk = (sunsetMin > 0 && m >= sunsetMin) || (visNorm >= 0 && visNorm < DUSK_LEVEL && m > 14 * 60);
  if (dusk && inside >= FLOCK_SIZE && !notifiedAllIn) {
    notify("All " + String(inside) + "/" + String(FLOCK_SIZE) + " chickens are in. Shut the gate!");
    notifiedAllIn = true;
  }
  if (sunsetMin > 0 && m >= sunsetMin + LATE_ALERT_MIN && inside < FLOCK_SIZE && !notifiedLate) {
    notify("Only " + String(inside) + "/" + String(FLOCK_SIZE) + " chickens in, " +
           String(LATE_ALERT_MIN) + " min after sunset.");
    notifiedLate = true;
  }
  if (dusk && inside >= FLOCK_SIZE && !doorShut) {
    if (doorOpenAllInSinceMs == 0) doorOpenAllInSinceMs = millis();
    if (!notifiedDoorOpen && millis() - doorOpenAllInSinceMs >= (uint32_t)DOOR_OPEN_ALERT_MIN * 60000UL) {
      notify("All " + String(inside) + " hens are in, but the door has been open for " + String(DOOR_OPEN_ALERT_MIN) + " min. Please shut it.");
      notifiedDoorOpen = true;
    }
  } else {
    doorOpenAllInSinceMs = 0;
  }
}

// ---------- status JSON (same fields as v3's /status) ----------
String statusJson() {
  JsonDocument d;
  d["fw"] = FW_VERSION;
  d["time"] = timeValid ? fmtTime(nowEpochMs()) : String("");
  d["inside"] = inside;
  d["flock"] = FLOCK_SIZE;
  d["door"] = doorShut ? "shut" : "open";
  d["door_since_s"] = (millis() - doorChangedMs) / 1000;
  d["light"] = serialized(String(visNorm, 4));
  d["blue_red"] = serialized(String(blueRed, 4));
  d["beam_outer"] = outerBroken ? "broken" : "clear";
  d["beam_inner"] = innerBroken ? "broken" : "clear";
  d["sunset"] = sunsetStr;
  d["last_pass"] = lastPass;
  d["uptime_s"] = millis() / 1000;
  String js; serializeJson(d, js);
  return js;
}

// ---------- MQTT ----------
// The callback only copies the command out: PubSubClient reuses one buffer for
// sending and receiving, so the command is handled later in loop().
void onMqtt(char* t, byte* payload, unsigned int len) {
  if (cmdPending) return;                         // one at a time; the app will time out and can retry
  cmdTooLong = len > sizeof(cmdBuf) - 1;
  cmdLen = cmdTooLong ? 0 : len;
  memcpy(cmdBuf, payload, cmdLen);
  cmdBuf[cmdLen] = 0;
  cmdPending = true;
}

void sendAck(const char* id, bool ok, const char* error) {
  JsonDocument d;
  d["id"] = id;
  d["ok"] = ok;
  if (error) d["error"] = error;
  String js; serializeJson(d, js);
  mqtt.publish(topic("ack").c_str(), js.c_str(), false);
}
void refuse(const char* id, const char* why, const char* reply) {
  logEvent(millis(), "CMD_REJECTED", why);
  sendAck(id, false, reply);
}

// Check every command before acting on it: the broker login is all that stands
// between the internet and the board.
void handleCommand() {
  if (!cmdPending) return;
  cmdPending = false;
  if (cmdTooLong) { refuse("", "too long", "The house kit did not understand that"); return; }

  uint32_t now = millis();
  int recent = 0, oldest = 0;
  for (int i = 0; i < MAX_CMDS_PER_MIN; i++) {
    if (cmdTimes[i] && now - cmdTimes[i] < 60000) recent++;
    if (cmdTimes[i] < cmdTimes[oldest]) oldest = i;
  }

  JsonDocument d;
  if (deserializeJson(d, cmdBuf, cmdLen)) { refuse("", "not JSON", "The house kit did not understand that"); return; }
  String id = d["id"].is<const char*>() ? String(d["id"].as<const char*>()).substring(0, 16) : String("");

  if (recent >= MAX_CMDS_PER_MIN) { refuse(id.c_str(), "too many commands", "Too many changes in a minute, try again shortly"); return; }
  cmdTimes[oldest] = now ? now : 1;

  if (!id.length() || !d["set"].is<JsonObject>()) { refuse(id.c_str(), "unknown command", "The house kit did not understand that"); return; }
  JsonObject set = d["set"].as<JsonObject>();
  if (set.size() == 0) { refuse(id.c_str(), "unknown command", "The house kit did not understand that"); return; }
  for (JsonPair kv : set) {
    String k = kv.key().c_str();
    if (k != "inside" && k != "flock") { refuse(id.c_str(), "unknown command", "The house kit did not understand that"); return; }
    if (!kv.value().is<int>() || kv.value().is<bool>()) { refuse(id.c_str(), "not whole numbers", "Numbers must be whole"); return; }
  }
  int newFlock = set["flock"].is<int>() ? set["flock"].as<int>() : FLOCK_SIZE;
  int newInside = set["inside"].is<int>() ? set["inside"].as<int>() : min(inside, newFlock);
  if (newFlock < 1 || newFlock > FLOCK_MAX) { refuse(id.c_str(), ("flock=" + String(newFlock)).c_str(), "Flock size must be 1 to 12"); return; }
  if (newInside < 0 || newInside > newFlock) { refuse(id.c_str(), ("inside=" + String(newInside)).c_str(), "Hens inside must be between 0 and the flock size"); return; }

  FLOCK_SIZE = newFlock;
  inside = newInside;
  String what;
  if (set["flock"].is<int>()) what += "flock=" + String(newFlock) + " ";
  if (set["inside"].is<int>()) what += "inside=" + String(newInside) + " ";
  what += "(app)";
  logEvent(millis(), "SET", what);
  publishAll();
  sendAck(id.c_str(), true, nullptr);
}

void publishLog() {
  String js = "[";
  for (int i = 0; i < logCount; i++) { if (i) js += ","; js += logRing[i]; }
  js += "]";
  if (mqtt.publish(topic("log").c_str(), js.c_str(), true)) logDirty = false;
}
void publishStatus() {
  if (mqtt.publish(topic("status").c_str(), statusJson().c_str(), true)) { statusDirty = false; lastStatusPub = millis(); }
}
void publishAll() {
  if (!mqtt.connected()) return;
  publishStatus();
  if (logDirty) publishLog();
}

void mqttConnect() {
  if (apMode || WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  if (lastMqttTry && millis() - lastMqttTry < 10000) return;   // try at most every 10 s
  lastMqttTry = millis();
  String id = "chickengate-board-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  Serial.print("MQTT connecting to "); Serial.print(MQTT_HOST); Serial.print(" ... ");
  // last will: the broker publishes "offline" (retained) if the board drops off
  if (mqtt.connect(id.c_str(), MQTT_USER, MQTT_PASS, topic("online").c_str(), 1, true, "offline")) {
    Serial.println("connected");
    mqtt.publish(topic("online").c_str(), "online", true);
    mqtt.subscribe(topic("cmd").c_str(), 1);
    logDirty = true;
    publishAll();
  } else {
    // -2 = could not open TLS (check time, certificate, port); 4 = bad username/password; 5 = not authorised
    Serial.println("failed, state " + String(mqtt.state()));
  }
}

// ---------- local web page (v3) - only if LOCAL_WEB or in hotspot mode ----------
void handleRoot() {
  String h = F("<!doctype html><html><head><meta name=viewport content='width=device-width,initial-scale=1'>"
    "<meta http-equiv=refresh content=10><title>Chicken Gate</title><style>"
    "body{font-family:sans-serif;max-width:480px;margin:auto;padding:12px}"
    ".big{font-size:56px;font-weight:bold;text-align:center}"
    "a.b,button{display:inline-block;padding:14px;margin:4px;border:1px solid #888;border-radius:8px;"
    "text-decoration:none;color:#000;background:#eee;font-size:16px}"
    "td{padding:3px 8px}</style></head><body><h2>Chicken Gate</h2>");
  h += "<div class=big>" + String(inside) + " / " + String(FLOCK_SIZE) + "</div><table>";
  h += "<tr><td>Time</td><td>" + (timeValid ? fmtTime(nowEpochMs()).substring(0, 19) : String("NOT SET")) + "</td></tr>";
  h += "<tr><td>Last pass</td><td>" + lastPass + "</td></tr>";
  h += "<tr><td>In / Out / Abort</td><td>" + String(totalIn) + " / " + String(totalOut) + " / " + String(totalAbort) + "</td></tr>";
  h += "<tr><td>Door</td><td><b>" + String(doorShut ? "SHUT" : "OPEN") + "</b></td></tr>";
  h += "<tr><td>Light (vis_norm)</td><td>" + String(visNorm, 2) + "</td></tr>";
  h += "<tr><td>Cloud (MQTT)</td><td>" + String(mqtt.connected() ? "connected" : "not connected") + "</td></tr></table>";
  h += F("<h3>Ground truth</h3>"
    "<a class=b href='/mark?e=SAW_IN'>Saw 1 IN</a><a class=b href='/mark?e=SAW_OUT'>Saw 1 OUT</a>"
    "<a class=b href='/mark?e=SAW_TURNBACK'>Saw turn-back</a>"
    "<h3>Data</h3><a class=b href='/light.csv'>light.csv</a><a class=b href='/events.csv'>events.csv</a>"
    "<h3>Setup</h3><a class=b href='/set?inside=0'>Set inside = 0</a>"
    "<button onclick=\"location='/settime?e='+Math.floor(Date.now()/1000)\">Sync time from phone</button>"
    "</body></html>");
  server.send(200, "text/html", h);
}
void sendFile(const char* path) {
  File f = LittleFS.open(path, "r");
  if (!f) { server.send(404, "text/plain", "no data yet"); return; }
  server.sendHeader("Content-Disposition", String("attachment; filename=") + (path + 1));
  server.streamFile(f, "text/csv");
  f.close();
}
void redirectHome() { server.sendHeader("Location", "/"); server.send(303); }

void setupWeb() {
  server.on("/", handleRoot);
  server.on("/status", [] { server.send(200, "application/json", statusJson()); });
  server.on("/light.csv",  [] { sendFile("/light.csv"); });
  server.on("/events.csv", [] { sendFile("/events.csv"); });
  server.on("/mark", [] { logEvent(millis(), "MARK", server.arg("e").substring(0, 20)); redirectHome(); });
  server.on("/set", [] {
    if (server.hasArg("inside")) {
      int v = server.arg("inside").toInt();
      if (v >= 0 && v <= FLOCK_SIZE) { inside = v; logEvent(millis(), "SET", "inside=" + String(inside) + " (local)"); }
    }
    redirectHome();
  });
  server.on("/settime", [] {
    struct timeval tv = { (time_t)server.arg("e").toInt(), 0 };
    settimeofday(&tv, nullptr); timeValid = true;
    logEvent(millis(), "SET", "time from phone");
    redirectHome();
  });
  server.begin();
  webOn = true;
}

// ---------- setup / loop ----------
void setup() {
  Serial.begin(115200);
  delay(300);
  LittleFS.begin(true);
  setenv("TZ", TZ_UK, 1); tzset();

  pinMode(PIN_OUTER, INPUT_PULLUP);
  pinMode(PIN_INNER, INPUT_PULLUP);
  outerBroken = digitalRead(PIN_OUTER) == LOW;
  innerBroken = digitalRead(PIN_INNER) == LOW;
  attachInterrupt(digitalPinToInterrupt(PIN_OUTER), isrOuter, CHANGE);
  attachInterrupt(digitalPinToInterrupt(PIN_INNER), isrInner, CHANGE);
  pinMode(PIN_DOOR, INPUT_PULLUP);
  doorShut = doorRaw = readDoorRaw();
  doorRawChangedMs = doorChangedMs = millis();

  Wire.begin(21, 22);
  sensorOK = setupSpectral();
  Serial.println(sensorOK ? "AS7343 OK" : "AS7343 FAILED - check wiring");

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("WiFi '"); Serial.print(WIFI_SSID); Serial.print("' ");
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) { delay(500); Serial.print("."); }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nIP: " + WiFi.localIP().toString());
    configTzTime(TZ_UK, "pool.ntp.org", "time.google.com");
    struct tm t;
    timeValid = getLocalTime(&t, 15000);    // TLS needs the right time to check certificates
    Serial.println(timeValid ? "Clock set" : "Clock NOT set - TLS will fail until it is");
    if (LOCAL_WEB) { MDNS.begin("chickengate"); setupWeb(); }
  } else {
    int st = WiFi.status();
    Serial.println("\nWiFi FAILED, status " + String(st) +
      (st == WL_NO_SSID_AVAIL ? " = network name not found (name wrong, 5 GHz, or out of range)" :
       st == WL_CONNECT_FAILED ? " = found it but could not join (password wrong, or WPA3-only)" : ""));
    Serial.println("Networks this board can see (name, signal, channel, security):");
    int n = WiFi.scanNetworks();
    for (int i = 0; i < n; i++) {
      Serial.printf("  '%s'  %d dBm  ch %d  auth %d\n", WiFi.SSID(i).c_str(), WiFi.RSSI(i), WiFi.channel(i), (int)WiFi.encryptionType(i));
    }
    if (n <= 0) Serial.println("  (none)");
    Serial.println("Looking for: '" + String(WIFI_SSID) + "'");
    apMode = true;
    WiFi.mode(WIFI_AP);
    WiFi.softAP("ChickenGate", AP_PASS);
    Serial.println("AP mode: connect to ChickenGate, open http://192.168.4.1/");
    setupWeb();
  }

  mqttNet.setCACert(MQTT_ROOT_CA);           // only trust the broker's real certificate
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setBufferSize(6144);                  // the retained log is a few kB
  mqtt.setKeepAlive(30);
  mqtt.setSocketTimeout(10);
  mqtt.setCallback(onMqtt);

  logEvent(millis(), "BOOT", String("fw=") + FW_VERSION + " sensor=" + (sensorOK ? "ok" : "fail") + " door=" + (doorShut ? "SHUT" : "OPEN") + " beams O=" +
           (outerBroken ? "BROKEN" : "ok") + " I=" + (innerBroken ? "BROKEN" : "ok"));
  fetchSunset();
  readLight();
  lastLight = millis();
  mqttConnect();
}

void loop() {
  while (edgeTail != edgeHead) {
    Edge e = { edgeBuf[edgeTail].ms, edgeBuf[edgeTail].sensor, edgeBuf[edgeTail].broken };
    edgeTail = (edgeTail + 1) & 127;
    handleEdge(e);
  }
  checkPassDone();
  checkDoor();
  if (webOn) server.handleClient();

  mqttConnect();
  if (mqtt.connected()) {
    mqtt.loop();
    handleCommand();
    if (statusDirty || logDirty || millis() - lastStatusPub > 60000) publishAll();
  }

  if (millis() - lastLight >= LIGHT_PERIOD_MS) {
    lastLight = millis();
    readLight();
    checkAlerts();
    statusDirty = true;                      // new light reading for the app
  }
  if (!apMode && WiFi.status() != WL_CONNECTED) {
    static uint32_t lr = 0;
    if (millis() - lr > 30000) { lr = millis(); WiFi.reconnect(); }
  }
  // Hotspot fallback: try the home WiFi again every 5 min (restart), unless someone is using the hotspot.
  if (apMode && millis() > 300000UL && WiFi.softAPgetStationNum() == 0) {
    Serial.println("Hotspot mode for 5 min with nobody connected - restarting to try WiFi again");
    delay(100);
    ESP.restart();
  }
  if (!timeValid && !apMode && WiFi.status() == WL_CONNECTED) {
    static uint32_t lt = 0;
    if (millis() - lt > 60000) { lt = millis(); struct tm t; timeValid = getLocalTime(&t, 100); }
  }
}
