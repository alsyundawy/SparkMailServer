/*
 * autodiscover.go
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

// RenderOutlookAutodiscoverXML renders Exchange/Outlook Autodiscover.xml using XML-escaped email/host inputs.
func RenderOutlookAutodiscoverXML(email, mailHost string) string {
	safeEmail := html.EscapeString(strings.TrimSpace(email))
	safeHost := html.EscapeString(strings.TrimSpace(mailHost))
	return fmt.Sprintf(`<?xml version="1.0" encoding="utf-8" ?>
<Autodiscover xmlns="http://schemas.microsoft.com/exchange/autodiscover/responseschema/2006">
  <Response xmlns="http://schemas.microsoft.com/exchange/autodiscover/outlook/responseschema/2006a">
    <User><AutoDiscoverSMTPAddress>%s</AutoDiscoverSMTPAddress></User>
    <Account>
      <AccountType>email</AccountType>
      <Action>settings</Action>
      <Protocol>
        <Type>IMAP</Type>
        <Server>%s</Server>
        <Port>993</Port>
        <SSL>on</SSL>
        <LoginName>%s</LoginName>
      </Protocol>
      <Protocol>
        <Type>SMTP</Type>
        <Server>%s</Server>
        <Port>465</Port>
        <SSL>on</SSL>
        <LoginName>%s</LoginName>
      </Protocol>
    </Account>
  </Response>
</Autodiscover>`, safeEmail, safeHost, safeEmail, safeHost, safeEmail)
}

// RenderThunderbirdAutoconfigXML renders Mozilla config-v1.1.xml cleanly.
func RenderThunderbirdAutoconfigXML(domain, mailHost, displayName string) string {
	safeDom := html.EscapeString(strings.TrimSpace(domain))
	safeHost := html.EscapeString(strings.TrimSpace(mailHost))
	safeDisp := html.EscapeString(strings.TrimSpace(displayName))
	return fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<clientConfig version="1.1">
  <emailProvider id="%s">
    <domain>%s</domain>
    <displayName>%s Mail</displayName>
    <incomingServer type="imap">
      <hostname>%s</hostname><port>993</port><socketType>SSL</socketType><authentication>password-cleartext</authentication><username>%%EMAILADDRESS%%</username>
    </incomingServer>
    <outgoingServer type="smtp">
      <hostname>%s</hostname><port>465</port><socketType>SSL</socketType><authentication>password-cleartext</authentication><username>%%EMAILADDRESS%%</username>
    </outgoingServer>
  </emailProvider>
</clientConfig>`, safeDom, safeDom, safeDisp, safeHost, safeHost)
}
