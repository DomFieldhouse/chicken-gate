// Copy this file to secrets.h (same folder) and fill in your own values.
// secrets.h is listed in .gitignore, so it never goes to GitHub.
#pragma once

#define WIFI_SSID   "your-wifi-name"
#define WIFI_PASS   "your-wifi-password"
#define MQTT_PASS   "password-of-the-board-user-on-EMQX"
#define NTFY_TOPIC  "a-long-random-topic-only-you-know"   // anyone who knows it can read the alerts
#define AP_PASS     "hotspot-password-8-chars-or-more"     // fallback hotspot if WiFi is down
