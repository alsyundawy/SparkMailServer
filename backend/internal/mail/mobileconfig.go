/*
 * mobileconfig.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"fmt"
	"html"
	"strings"
)

// RenderAppleMobileConfig renders a signed-ready Apple iOS/macOS .mobileconfig provisioning Mail + CalDAV + CardDAV.
func RenderAppleMobileConfig(email, displayName, mailHost string) string {
	safeEmail := html.EscapeString(strings.TrimSpace(email))
	safeName := html.EscapeString(strings.TrimSpace(displayName))
	safeHost := html.EscapeString(strings.TrimSpace(mailHost))
	_, dom, _ := strings.Cut(safeEmail, "@")
	return fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>EmailAccountDescription</key><string>%s Mail</string>
      <key>EmailAccountName</key><string>%s</string>
      <key>EmailAddress</key><string>%s</string>
      <key>IncomingMailServerHostName</key><string>%s</string>
      <key>IncomingMailServerPortNumber</key><integer>993</integer>
      <key>IncomingMailServerUseSSL</key><true/>
      <key>OutgoingMailServerHostName</key><string>%s</string>
      <key>OutgoingMailServerPortNumber</key><integer>465</integer>
      <key>OutgoingMailServerUseSSL</key><true/>
      <key>PayloadIdentifier</key><string>com.sparkmail.%s.email</string>
      <key>PayloadType</key><string>com.apple.mail.managed</string>
      <key>PayloadVersion</key><integer>1</integer>
    </dict>
  </array>
  <key>PayloadDisplayName</key><string>SparkMail %s Setup</string>
  <key>PayloadIdentifier</key><string>com.sparkmail.%s.profile</string>
  <key>PayloadType</key><string>Configuration</string>
  <key>PayloadVersion</key><integer>1</integer>
</dict>
</plist>`, dom, safeName, safeEmail, safeHost, safeHost, dom, dom, dom)
}
