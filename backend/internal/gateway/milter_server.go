/*
 * milter_server.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"path/filepath"
	"strings"
)

const (
	smficOptNeg  byte = 'O'
	smficMail    byte = 'M'
	smficRcpt    byte = 'R'
	smficHeader  byte = 'L'
	smficBody    byte = 'B'
	smficBodyEOB byte = 'E'
	smficQuit    byte = 'Q'

	smfirContinue   byte = 'c'
	smfirAccept     byte = 'a'
	smfirReject     byte = 'r'
	smfirQuarantine byte = 'q'
	smfirAddHeader  byte = 'h'
	smfirReplBody   byte = 'b'
	smfirReplyCode  byte = 'y'

	maxMilterBodyBufferBytes = 8 * 1024 * 1024
)

// DLRestrictionDecision indicates whether a sender is allowed to post to a distribution list.
type DLRestrictionDecision struct {
	Allowed bool
	Code    string
	Reason  string
}

// DisclaimerSpec defines per-domain outbound HTML/Text legal notice injection.
type DisclaimerSpec struct {
	Enabled    bool
	HTML       string
	Text       string
	Exclusions []string
}

func ReadMilterPacket(r io.Reader) (cmd byte, data []byte, err error) {
	var lenBuf [4]byte
	if _, err := io.ReadFull(r, lenBuf[:]); err != nil {
		return 0, nil, err
	}
	pktLen := binary.BigEndian.Uint32(lenBuf[:])
	if pktLen == 0 || pktLen > 16*1024*1024 {
		return 0, nil, fmt.Errorf("invalid milter packet length %d", pktLen)
	}
	payload := make([]byte, pktLen)
	if _, err := io.ReadFull(r, payload); err != nil {
		return 0, nil, err
	}
	return payload[0], payload[1:], nil
}

func WriteMilterPacket(w io.Writer, cmd byte, data []byte) error {
	pktLen := uint32(1 + len(data)) // #nosec G115 -- small bounded milter reply
	var lenBuf [4]byte
	binary.BigEndian.PutUint32(lenBuf[:], pktLen)
	if _, err := w.Write(lenBuf[:]); err != nil {
		return err
	}
	if _, err := w.Write([]byte{cmd}); err != nil {
		return err
	}
	if len(data) > 0 {
		if _, err := w.Write(data); err != nil {
			return err
		}
	}
	return nil
}

type MilterServer struct {
	LoadRules          func() []GatewayRule
	CheckDLRestriction func(sender, recipient string) DLRestrictionDecision
	ResolveDisclaimer  func(sender string) DisclaimerSpec
}

// InjectDisclaimer appends plain-text or HTML disclaimer cleanly before DKIM signing, skipping S/MIME signed parts.
func InjectDisclaimer(rawBody []byte, contentType string, spec DisclaimerSpec) ([]byte, bool) {
	if !spec.Enabled || (strings.TrimSpace(spec.Text) == "" && strings.TrimSpace(spec.HTML) == "") {
		return rawBody, false
	}
	lowerCT := strings.ToLower(contentType)
	// Preserve S/MIME and PGP cryptographic bodies untouched
	if strings.Contains(lowerCT, "multipart/signed") || strings.Contains(lowerCT, "pkcs7-signature") || strings.Contains(lowerCT, "pkcs7-mime") {
		return rawBody, false
	}
	bodyStr := string(rawBody)
	if strings.Contains(lowerCT, "text/html") && strings.TrimSpace(spec.HTML) != "" {
		snippet := `<div class="sparkmail-disclaimer" style="margin-top:16px;padding-top:10px;border-top:1px solid #d1d5db;font-size:12px;color:#6b7280">` + spec.HTML + `</div>`
		if idx := strings.LastIndex(strings.ToLower(bodyStr), "</body>"); idx >= 0 {
			return []byte(bodyStr[:idx] + snippet + bodyStr[idx:]), true
		}
		return []byte(bodyStr + "\r\n" + snippet), true
	}
	plainNotice := strings.TrimSpace(spec.Text)
	if plainNotice == "" {
		plainNotice = strings.TrimSpace(spec.HTML)
	}
	sep := "\r\n\r\n--\r\n"
	if strings.HasSuffix(bodyStr, "\n") {
		sep = "\r\n--\r\n"
	}
	return []byte(bodyStr + sep + plainNotice + "\r\n"), true
}

// HandleConn processes a Sendmail/Postfix Milter v2 binary stream deterministically sub-millisecond.
func (m *MilterServer) HandleConn(conn net.Conn) {
	defer func() { _ = conn.Close() }()
	var env MessageEnvelope
	env.Direction = "inbound"
	var contentType string
	var autoSubmitted string
	var bodyBuf []byte
	var bodyOverflow bool
	var rejectedAtRCPT bool

	for {
		cmd, data, err := ReadMilterPacket(conn)
		if err != nil {
			return
		}
		switch cmd {
		case smficOptNeg:
			// Version 2, SMFIF_ADDHDRS (0x01) | SMFIF_CHGBODY (0x02) | SMFIF_QUARANTINE (0x20), zero skip flags
			var resp [12]byte
			binary.BigEndian.PutUint32(resp[0:4], 2)
			binary.BigEndian.PutUint32(resp[4:8], 0x23)
			binary.BigEndian.PutUint32(resp[8:12], 0)
			if err := WriteMilterPacket(conn, smficOptNeg, resp[:]); err != nil {
				return
			}
		case smficMail:
			env = MessageEnvelope{Direction: "inbound", Sender: strings.Trim(strings.TrimRight(string(data), "\x00"), "<>")}
			contentType = ""
			autoSubmitted = ""
			bodyBuf = nil
			bodyOverflow = false
			rejectedAtRCPT = false
			_ = WriteMilterPacket(conn, smfirContinue, nil)
		case smficRcpt:
			rcpt := strings.Trim(strings.TrimRight(string(data), "\x00"), "<>")
			if m.CheckDLRestriction != nil && !rejectedAtRCPT {
				dlDec := m.CheckDLRestriction(env.Sender, rcpt)
				if !dlDec.Allowed {
					rejectedAtRCPT = true
					code := dlDec.Code
					if code == "" {
						code = "550 5.7.1 Distribution list posting restricted"
					}
					if dlDec.Reason != "" && !strings.Contains(code, dlDec.Reason) {
						code += ": " + dlDec.Reason
					}
					_ = WriteMilterPacket(conn, smfirReplyCode, append([]byte(code), 0))
					_ = WriteMilterPacket(conn, smfirReject, nil)
					continue
				}
			}
			env.Recipients = append(env.Recipients, rcpt)
			_ = WriteMilterPacket(conn, smfirContinue, nil)
		case smficHeader:
			parts := strings.Split(strings.TrimRight(string(data), "\x00"), "\x00")
			if len(parts) >= 2 {
				switch {
				case strings.EqualFold(parts[0], "Subject"):
					env.Subject = parts[1]
				case strings.EqualFold(parts[0], "Content-Type"):
					contentType = parts[1]
				case strings.EqualFold(parts[0], "Auto-Submitted"):
					autoSubmitted = parts[1]
				}
			}
			_ = WriteMilterPacket(conn, smfirContinue, nil)
		case smficBody:
			if !bodyOverflow {
				if len(bodyBuf)+len(data) <= maxMilterBodyBufferBytes {
					bodyBuf = append(bodyBuf, data...)
				} else {
					bodyOverflow = true
					bodyBuf = nil
				}
			}
			_ = WriteMilterPacket(conn, smfirContinue, nil)
		case smficBodyEOB:
			rules := []GatewayRule(nil)
			if m.LoadRules != nil {
				rules = m.LoadRules()
			}
			decision := EvaluateRules(rules, env)
			for hk, hv := range decision.AddedHeaders {
				hdrPayload := append([]byte(hk+"\x00"+hv), 0)
				_ = WriteMilterPacket(conn, smfirAddHeader, hdrPayload)
			}
			if decision.Disposition == "accept" && m.ResolveDisclaimer != nil && !bodyOverflow && len(bodyBuf) > 0 && autoSubmitted == "" {
				spec := m.ResolveDisclaimer(env.Sender)
				if modified, changed := InjectDisclaimer(bodyBuf, contentType, spec); changed {
					_ = WriteMilterPacket(conn, smfirReplBody, modified)
				}
			}
			switch decision.Disposition {
			case "block":
				_ = WriteMilterPacket(conn, smfirReject, nil)
			case "quarantine":
				_ = WriteMilterPacket(conn, smfirQuarantine, append([]byte(decision.Reason), 0))
			default:
				_ = WriteMilterPacket(conn, smfirAccept, nil)
			}
		case smficQuit:
			return
		default:
			_ = WriteMilterPacket(conn, smfirContinue, nil)
		}
	}
}

// ListenAndServeUnix runs the Postfix Milter socket on 127.0.0.1 or UNIX socket path.
func (m *MilterServer) ListenAndServe(network, addr string) (net.Listener, error) {
	if network == "unix" {
		addr = filepath.Clean(addr)
	}
	lis, err := net.Listen(network, addr)
	if err != nil {
		return nil, err
	}
	go func() {
		for {
			c, err := lis.Accept()
			if err != nil {
				return
			}
			go m.HandleConn(c)
		}
	}()
	return lis, nil
}
