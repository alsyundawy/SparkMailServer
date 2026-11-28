/*
 * mime_parser.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"bytes"
	"errors"
	"io"
	"net/mail"
	"strings"

	gomessage "github.com/emersion/go-message"
	_ "github.com/emersion/go-message/charset" // RFC 2047 international charset decoding
)

type ParsedAttachment struct {
	Filename    string `json:"filename"`
	ContentType string `json:"content_type"`
	ContentID   string `json:"content_id"`
	IsInline    bool   `json:"is_inline"`
	Data        []byte `json:"-"`
}

type ParsedMessage struct {
	MessageID   string             `json:"message_id"`
	InReplyTo   string             `json:"in_reply_to"`
	References  []string           `json:"references"`
	From        string             `json:"from"`
	To          []string           `json:"to"`
	Cc          []string           `json:"cc"`
	Subject     string             `json:"subject"`
	TextBody    string             `json:"text_body"`
	HTMLBody    string             `json:"html_body"`
	Snippet     string             `json:"snippet"`
	Attachments []ParsedAttachment `json:"attachments"`
}

// ParseRawRFC5322 extracts headers, plain/HTML bodies, and bounded attachments cleanly via emersion/go-message.
func ParseRawRFC5322(raw []byte) (*ParsedMessage, error) {
	ent, err := gomessage.Read(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	h := ent.Header
	msg := &ParsedMessage{
		MessageID: strings.Trim(strings.TrimSpace(h.Get("Message-ID")), "<>"),
		InReplyTo: strings.Trim(strings.TrimSpace(h.Get("In-Reply-To")), "<>"),
		From:      strings.TrimSpace(h.Get("From")),
		Subject:   strings.TrimSpace(h.Get("Subject")),
	}
	if refs := strings.Fields(h.Get("References")); len(refs) > 0 {
		for _, r := range refs {
			msg.References = append(msg.References, strings.Trim(r, "<>"))
		}
	}
	if list, err := mail.ParseAddressList(h.Get("To")); err == nil {
		for _, a := range list {
			msg.To = append(msg.To, strings.ToLower(a.Address))
		}
	}
	if list, err := mail.ParseAddressList(h.Get("Cc")); err == nil {
		for _, a := range list {
			msg.Cc = append(msg.Cc, strings.ToLower(a.Address))
		}
	}

	if err := walkEntityParts(ent, msg); err != nil {
		return nil, err
	}
	sn := strings.TrimSpace(msg.TextBody)
	if sn == "" {
		sn = msg.Subject
	}
	if len(sn) > 160 {
		sn = sn[:160]
	}
	msg.Snippet = sn
	return msg, nil
}

func walkEntityParts(ent *gomessage.Entity, out *ParsedMessage) error {
	if mr := ent.MultipartReader(); mr != nil {
		for {
			part, err := mr.NextPart()
			if errors.Is(err, io.EOF) {
				return nil
			}
			if err != nil {
				return err
			}
			if wErr := walkEntityParts(part, out); wErr != nil {
				return wErr
			}
		}
	}

	mediaType, params, _ := ent.Header.ContentType()
	disp, dispParams, _ := ent.Header.ContentDisposition()
	bodyBytes, err := io.ReadAll(io.LimitReader(ent.Body, 50*1024*1024))
	if err != nil {
		return err
	}
	filename := dispParams["filename"]
	if filename == "" {
		filename = params["name"]
	}

	if strings.EqualFold(disp, "attachment") || filename != "" {
		out.Attachments = append(out.Attachments, ParsedAttachment{
			Filename:    filename,
			ContentType: mediaType,
			ContentID:   strings.Trim(ent.Header.Get("Content-ID"), "<>"),
			IsInline:    strings.EqualFold(disp, "inline"),
			Data:        bodyBytes,
		})
		return nil
	}

	switch strings.ToLower(mediaType) {
	case "text/plain", "":
		out.TextBody += string(bodyBytes)
	case "text/html":
		out.HTMLBody += string(bodyBytes)
	}
	return nil
}
