/*
  Chicken Gate Sensor - data collection + phone alerts  (firmware v3: + door sensor)
  ESP32 + AS7343 (I2C) + 2x IR break-beam sensors

  Libraries (Arduino Library Manager):
    - "SparkFun AS7343 Arduino Library"
  Board: ESP32 Dev Module (esp32 core 2.x or 3.x)

  Wiring:
    AS7343  VIN->3V3  GND->GND  SDA->GPIO21  SCL->GPIO22
    Beam OUTER (outside side of pop-hole) receiver signal -> GPIO26
    Beam INNER (coop side of pop-hole)    receiver signal -> GPIO27
    Beam receivers: red->5V (or 3V3), black->GND, white(signal)->GPIO (internal pull-up used)
    Beam emitters:  red->5V, black->GND
    Signal reads LOW when beam is broken.
    Door reed switch (2 wires, either way round): one wire -> GPIO33, other -> GND.
    Magnet on the door, switch on the frame. Door shut = magnet near = switch closed = LOW.

  Phone:
    - Same WiFi: open http://<ip shown on Serial>/ (or http://chickengate.local/)
    - Push alerts: install the "ntfy" app, subscribe to NTFY_TOPIC below.
    - If WiFi fails the ESP32 makes its own hotspot "ChickenGate" (pw: set in softAP() below),
      open http://192.168.4.1/ and press "Sync time from phone".

  Files logged to flash (download from the web page):
    /light.csv   every LIGHT_PERIOD_MS: time, ms, gain, 18 raw channels, vis_norm, blue_red
    /events.csv  every beam edge, pass decision, manual mark, notification, sunset fetch
*/

#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <LittleFS.h>
#include <Wire.h>
#include <time.h>
#include <sys/time.h>
#include <SparkFun_AS7343.h>

// ======================= CONFIG - EDIT THESE =======================
const char* WIFI_SSID   = "YOUR_WIFI";
const char* WIFI_PASS   = "YOUR_PASSWORD";
const char* NTFY_TOPIC  = "YOUR_NTFY_TOPIC";  // make this unique/unguessable
const char* LAT         = "52.2053";    // your coop latitude
const char* LNG         = "0.1192";    // your coop longitude
int   FLOCK_SIZE        = 3;            // can also be changed from the web page
float DUSK_LEVEL        = 0.2;         // vis_norm "dark" threshold - CALIBRATE from tomorrow's data
const int PIN_OUTER     = 26;
const int PIN_INNER     = 27;
const int PIN_DOOR      = 33;           // reed switch to GND (internal pull-up used)
const int DOOR_SHUT_LEVEL = LOW;        // if your switch is the opposite type, change to HIGH
const uint32_t DOOR_DEBOUNCE_MS = 50;   // ignore door flickers shorter than this
const int DOOR_OPEN_ALERT_MIN   = 20;   // all in + dusk + door still open this long -> alert
const uint32_t LIGHT_PERIOD_MS = 30000; // light sample interval
const uint32_t CLEAR_HOLD_MS   = 1500;  // both beams clear this long = pass finished (v2: was 300, lab tests showed splitting)
const uint32_t BLOCKED_MS      = 60000; // a beam broken this long = blocked (gate shut / hen sitting) -> logged once
const char* FW_VERSION = "v3";
const int LATE_ALERT_MIN       = 45;    // alert if not all in this many min after sunset
const char* TZ_UK = "GMT0BST,M3.5.0/1,M10.5.0";
// ===================================================================

SfeAS7343ArdI2C spec;
WebServer server(80);

// ---------- beam ISR ring buffer ----------
struct Edge { uint32_t ms; uint8_t sensor; uint8_t broken; };
volatile Edge edgeBuf[128];
volatile uint8_t edgeHead = 0, edgeTail = 0;

void IRAM_ATTR pushEdge(uint8_t sensor, int pin) {
  uint8_t next = (edgeHead + 1) & 127;
  if (next == edgeTail) return;                 // buffer full, drop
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
int gainIdx = 6;                                 // start at 32x
const uint16_t FULL_SCALE = 60000;               // ATIME=99, ASTEP=599 -> 100*600 counts
uint16_t ch[ksfAS7343NumChannels];
float visNorm = -1, blueRed = -1;
bool sensorOK = false;

int sunsetMin = -1, civilEndMin = -1, sunDay = -1;
String sunsetStr = "?", civilStr = "?";
bool notifiedAllIn = false, notifiedLate = false;

// ---------- door sensor state ----------
bool doorShut = false;              // debounced state
bool doorRaw = false;               // last raw reading
uint32_t doorRawChangedMs = 0;      // when the raw reading last changed
uint32_t doorChangedMs = 0;         // when the debounced state last changed
uint32_t doorOpenAllInSinceMs = 0;  // when "dusk + all in + door open" started (0 = not now)
bool notifiedDoorOpen = false;
uint32_t lastLight = 0;
bool timeValid = false;
bool apMode = false;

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
// convert a millis() stamp to wall-clock epoch ms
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
  String detail = detail0; detail.replace(",", ";");   // v2: commas in a message broke the CSV
  String line = fmtTime(msToEpoch(ms)) + "," + String(ms) + "," + type + "," + detail + "," + String(inside);
  appendLine("/events.csv", line, "time,ms,type,detail,inside");
  Serial.println("EVT " + line);
}

// ---------- notifications ----------
void notify(const String& msg) {
  if (apMode || WiFi.status() != WL_CONNECTED) { logEvent(millis(), "NOTIFY_FAIL", msg); return; }
  WiFiClientSecure c; c.setInsecure();
  HTTPClient h;
  h.begin(c, String("https://ntfy.sh/") + NTFY_TOPIC);
  h.addHeader("Title", "Chicken coop");
  h.addHeader("Tags", "chicken");
  int code = h.POST(msg);
  h.end();
  logEvent(millis(), "NOTIFY", msg + " (http " + String(code) + ")");
}

// ---------- sunset API ----------
int extractMin(const String& body, const char* key, String& out) {
  String k = String("\"") + key + "\":\"";
  int i = body.indexOf(k);
  if (i < 0) return -1;
  i += k.length();                                // e.g. 2026-11-22T15:58:30+00:00
  out = body.substring(i + 11, i + 16);           // HH:MM (local, because tzid is set)
  return body.substring(i + 11, i + 13).toInt() * 60 + body.substring(i + 14, i + 16).toInt();
}
void fetchSunset() {
  if (apMode || WiFi.status() != WL_CONNECTED) return;
  WiFiClientSecure c; c.setInsecure();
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
  spec.setRegisterBank(REG_BANK_0);               // ATIME/ASTEP live in bank 0
  writeReg8(0x81, 99);                            // ATIME = 99
  writeReg8(0xD4, 599 & 0xFF);                    // ASTEP low  (599 -> ~1.67 ms step)
  writeReg8(0xD5, 599 >> 8);                      // ASTEP high => ~167 ms per cycle, max 60000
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
  for (int tries = 0; tries < 5; tries++) {      // simple auto-gain
    delay(600);                                   // wait one full 18-channel cycle (3 x 167 ms)
    if (!spec.readSpectraDataFromSensor()) return;
    spec.getData(ch);
    uint16_t m = maxChannel();
    if (m > FULL_SCALE * 0.9 && gainIdx > 0)        gainIdx--;
    else if (m < FULL_SCALE * 0.05 && gainIdx < 12) gainIdx++;
    else break;
    spec.setAgain((sfe_as7343_again_t)gainIdx);
  }
  float g = GAINX[gainIdx];
  visNorm = (ch[CH_VIS_1] + ch[CH_VIS_2] + ch[CH_VIS_3]) / 3.0 / g;   // gain-independent brightness
  blueRed = ch[CH_RED_F7_690NM] > 0 ? (float)ch[CH_BLUE_FZ_450NM] / ch[CH_RED_F7_690NM] : -1;

  String line = fmtTime(nowEpochMs()) + "," + String(millis()) + "," + String(g, 1);
  for (int i = 0; i < ksfAS7343NumChannels; i++) line += "," + String(ch[i]);
  line += "," + String(visNorm, 4) + "," + String(blueRed, 4);
  appendLine("/light.csv", line,
    "time,ms,gain,F_450,F_555,F_600,NIR_855,VIS1,FD1,F2_425,F3_475,F4_515,F6_640,VIS2,FD2,"
    "F1_405,F7_690,F8_745,F5_550,VIS3,FD3,vis_norm,blue_red");
  Serial.println("LIGHT " + line);
}

// ---------- pass logic ----------
// IN  = first beam broken was OUTER and last beam cleared was INNER
// OUT = first beam broken was INNER and last beam cleared was OUTER
// anything else (hen peeked and turned back) = ABORT
void handleEdge(const Edge& e) {
  bool* s = (e.sensor == 'O') ? &outerBroken : &innerBroken;
  if (*s == (bool)e.broken) return;              // no real change (bounce)
  *s = e.broken;
  logEvent(e.ms, "BEAM", String((char)e.sensor) + (e.broken ? "_BROKEN" : "_CLEAR"));
  if (e.broken && !pass.active) { pass = {true, (char)e.sensor, 0, e.ms, e.ms, 0, false}; }
  if (!e.broken) pass.lastClear = e.sensor;
  pass.lastEdge = e.ms; pass.edges++;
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
      if (timeValid && nowMinOfDay() > 14 * 60) {          // only report evening shutting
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
  if (m >= 12 * 60 && m < 12 * 60 + 2) { notifiedAllIn = notifiedLate = notifiedDoorOpen = false; }  // daily reset at noon
  if (sunDay != nowDay() && m > 1) fetchSunset();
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
  // door still open after everyone is in at dusk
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

// ---------- web ----------
void handleRoot() {
  String h = F("<!doctype html><html><head><meta name=viewport content='width=device-width,initial-scale=1'>"
    "<meta http-equiv=refresh content=10><title>Chicken Gate</title><style>"
    "body{font-family:sans-serif;max-width:480px;margin:auto;padding:12px}"
    ".big{font-size:56px;font-weight:bold;text-align:center}"
    "a.b,button{display:inline-block;padding:14px;margin:4px;border:1px solid #888;border-radius:8px;"
    "text-decoration:none;color:#000;background:#eee;font-size:16px}"
    "td{padding:3px 8px}</style></head><body><h2>Chicken Gate</h2>");
  h += "<div class=big>" + String(inside) + " / " + String(FLOCK_SIZE) + "</div>";
  h += "<p style='text-align:center'>" + String(inside >= FLOCK_SIZE ? "All in - shut the gate" : "Not all in yet") + "</p><table>";
  h += "<tr><td>Time</td><td>" + (timeValid ? fmtTime(nowEpochMs()).substring(0, 19) : String("NOT SET")) + "</td></tr>";
  h += "<tr><td>Last pass</td><td>" + lastPass + "</td></tr>";
  h += "<tr><td>In / Out / Abort</td><td>" + String(totalIn) + " / " + String(totalOut) + " / " + String(totalAbort) + "</td></tr>";
  h += "<tr><td>Beams O / I</td><td>" + String(outerBroken ? "BROKEN" : "ok") + " / " + String(innerBroken ? "BROKEN" : "ok") + "</td></tr>";
  h += "<tr><td>Door</td><td><b>" + String(doorShut ? "SHUT" : "OPEN") + "</b> (for " + String((millis() - doorChangedMs) / 60000) + " min)</td></tr>";
  h += "<tr><td>Light (vis_norm)</td><td>" + String(visNorm, 2) + " (dusk &lt; " + String(DUSK_LEVEL, 1) + ")</td></tr>";
  h += "<tr><td>Blue/Red</td><td>" + String(blueRed, 3) + "</td></tr>";
  h += "<tr><td>Gain</td><td>" + String(GAINX[gainIdx], 1) + "x" + String(sensorOK ? "" : " SENSOR FAIL") + "</td></tr>";
  h += "<tr><td>Sunset / civil end</td><td>" + sunsetStr + " / " + civilStr + "</td></tr>";
  h += "<tr><td>Flash used</td><td>" + String(LittleFS.usedBytes() / 1024) + " / " + String(LittleFS.totalBytes() / 1024) + " kB</td></tr></table>";
  h += F("<h3>Ground truth (tap straight AFTER each crossing)</h3>"
    "<a class=b href='/mark?e=SAW_IN'>Saw 1 IN</a><a class=b href='/mark?e=SAW_OUT'>Saw 1 OUT</a>"
    "<a class=b href='/mark?e=SAW_TURNBACK'>Saw turn-back</a><a class=b href='/mark?e=ALL_IN'>All in (manual)</a>"
    "<a class=b href='/mark?e=GATE_SHUT'>Gate shut</a>"
    "<h3>Data</h3><a class=b href='/light.csv'>light.csv</a><a class=b href='/events.csv'>events.csv</a>"
    "<h3>Setup</h3><a class=b href='/set?inside=0'>Set inside = 0</a>"
    "<a class=b href='/set?test=1'>Test notification</a>"
    "<button onclick=\"location='/settime?e='+Math.floor(Date.now()/1000)\">Sync time from phone</button>"
    "<a class=b href='/clear' onclick=\"return confirm('Delete all logs?')\">Clear logs</a>"
    "<p style='font-size:12px'>Also: /set?flock=N  /set?inside=N  /set?dusk=X</p></body></html>");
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
  server.on("/status", [] {   // machine-readable status for a future web app
    String j = String("{\"fw\":\"") + FW_VERSION + "\",\"time\":\"" + (timeValid ? fmtTime(nowEpochMs()) : String("")) +
      "\",\"inside\":" + String(inside) + ",\"flock\":" + String(FLOCK_SIZE) +
      ",\"door\":\"" + (doorShut ? "shut" : "open") + "\",\"door_since_s\":" + String((millis() - doorChangedMs) / 1000) +
      ",\"light\":" + String(visNorm, 4) + ",\"blue_red\":" + String(blueRed, 4) +
      ",\"beam_outer\":\"" + (outerBroken ? "broken" : "clear") + "\",\"beam_inner\":\"" + (innerBroken ? "broken" : "clear") +
      "\",\"sunset\":\"" + sunsetStr + "\",\"last_pass\":\"" + lastPass + "\",\"uptime_s\":" + String(millis() / 1000) + "}";
    server.sendHeader("Access-Control-Allow-Origin", "*");
    server.send(200, "application/json", j);
  });
  server.on("/light.csv",  [] { sendFile("/light.csv"); });
  server.on("/events.csv", [] { sendFile("/events.csv"); });
  server.on("/mark", [] { logEvent(millis(), "MARK", server.arg("e")); redirectHome(); });
  server.on("/set", [] {
    if (server.hasArg("inside")) { inside = server.arg("inside").toInt(); logEvent(millis(), "SET", "inside=" + String(inside)); }
    if (server.hasArg("flock"))  { FLOCK_SIZE = server.arg("flock").toInt(); logEvent(millis(), "SET", "flock=" + String(FLOCK_SIZE)); }
    if (server.hasArg("dusk"))   { DUSK_LEVEL = server.arg("dusk").toFloat(); logEvent(millis(), "SET", "dusk=" + String(DUSK_LEVEL)); }
    if (server.hasArg("test"))   notify("Test notification from the coop");
    redirectHome();
  });
  server.on("/settime", [] {
    struct timeval tv = { (time_t)server.arg("e").toInt(), 0 };
    settimeofday(&tv, nullptr); timeValid = true;
    logEvent(millis(), "SET", "time from phone");
    redirectHome();
  });
  server.on("/clear", [] {
    LittleFS.remove("/light.csv"); LittleFS.remove("/events.csv");
    totalIn = totalOut = totalAbort = 0;
    logEvent(millis(), "SET", "logs cleared"); redirectHome();
  });
  server.begin();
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
  Serial.print("WiFi");
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) { delay(500); Serial.print("."); }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nIP: " + WiFi.localIP().toString());
    configTzTime(TZ_UK, "pool.ntp.org", "time.google.com");
    struct tm t;
    timeValid = getLocalTime(&t, 15000);
    MDNS.begin("chickengate");
  } else {
    apMode = true;
    WiFi.mode(WIFI_AP);
    WiFi.softAP("ChickenGate", "YOUR_HOTSPOT_PASSWORD");
    Serial.println("\nAP mode: connect to ChickenGate, open http://192.168.4.1/");
  }
  setupWeb();
  logEvent(millis(), "BOOT", String("fw=") + FW_VERSION + " clear_hold_ms=" + String(CLEAR_HOLD_MS) + " sensor=" + (sensorOK ? "ok" : "fail") + " door=" + (doorShut ? "SHUT" : "OPEN") + " beams O=" +
           (outerBroken ? "BROKEN" : "ok") + " I=" + (innerBroken ? "BROKEN" : "ok"));
  fetchSunset();
  readLight();
  lastLight = millis();
}

void loop() {
  while (edgeTail != edgeHead) {                  // drain beam edges from ISR
    Edge e = { edgeBuf[edgeTail].ms, edgeBuf[edgeTail].sensor, edgeBuf[edgeTail].broken };
    edgeTail = (edgeTail + 1) & 127;
    handleEdge(e);
  }
  checkPassDone();
  checkDoor();
  server.handleClient();

  if (millis() - lastLight >= LIGHT_PERIOD_MS) {  // v2: keep logging light during crossings (beam edges are timestamped by the interrupt)
    lastLight = millis();
    readLight();
    checkAlerts();
  }
  if (!apMode && WiFi.status() != WL_CONNECTED) { static uint32_t lr = 0; if (millis() - lr > 30000) { lr = millis(); WiFi.reconnect(); } }
}
