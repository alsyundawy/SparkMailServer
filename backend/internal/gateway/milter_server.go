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
	smficBodyEOB byte = 'E'
	smficQuit    byte = 'Q'

	smfirContinue   byte = 'c'
	smfirAccept     byte = 'a'
	smfirReject     byte = 'r'
	smfirQuarantine byte = 'q'
	smfirAddHeader  byte = 'h'
)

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
	LoadRules func() []GatewayRule
}

// HandleConn processes a Sendmail/Postfix Milter v2 binary stream deterministically sub-millisecond.
func (m *MilterServer) HandleConn(conn net.Conn) {
	defer func() { _ = conn.Close() }()
	var env MessageEnvelope
	env.Direction = "inbound"

	for {
		cmd, data, err := ReadMilterPacket(conn)
		if err != nil {
			return
		}
		switch cmd {
		case smficOptNeg:
			// Version 2, SMFIF_ADDHDRS (0x01) | SMFIF_QUARANTINE (0x20), zero protocol skip flags
			var resp [12]byte
			binary.BigEndian.PutUint32(resp[0:4], 2)
			binary.BigEndian.PutUint32(resp[4:8], 0x21)
			binary.BigEndian.PutUint32(resp[8:12], 0)
			if err := WriteMilterPacket(conn, smficOptNeg, resp[:]); err != nil {
				return
			}
		case smficMail:
			env = MessageEnvelope{Direction: "inbound", Sender: strings.Trim(strings.TrimRight(string(data), "\x00"), "<>")}
			_ = WriteMilterPacket(conn, smfirContinue, nil)
		case smficRcpt:
			env.Recipients = append(env.Recipients, strings.Trim(strings.TrimRight(string(data), "\x00"), "<>"))
			_ = WriteMilterPacket(conn, smfirContinue, nil)
		case smficHeader:
			parts := strings.Split(strings.TrimRight(string(data), "\x00"), "\x00")
			if len(parts) >= 2 && strings.EqualFold(parts[0], "Subject") {
				env.Subject = parts[1]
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
