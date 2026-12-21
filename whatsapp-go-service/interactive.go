package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
)

// ─────────────────────────────────────────────────────────────────────────────
// Interactive messages (buttons / list / carousel) — Proof of Concept.
//
// whatsmeow has NO native helpers for these; we build the raw protos by hand,
// mirroring the InfiniteAPI/Baileys "nativeButtons / nativeList / nativeCarousel"
// shape. Modern interactive messages are sent wrapped in a ViewOnceMessage with
// a MessageContextInfo (deviceListMetadataVersion=2) — the same envelope Baileys
// injects. Rendering on the recipient's device depends on account type and the
// WhatsApp client version, so every handler degrades to an honest text fallback.
// ─────────────────────────────────────────────────────────────────────────────

// ── Public request shapes (mirror the AtendZappy/InfiniteAPI helper) ──────────

type interactiveButtonReq struct {
	Type        string `json:"type"`        // url | call | copy | reply
	DisplayText string `json:"displayText"` // visible label
	Value       string `json:"value"`       // url / phone / copy code / reply id
}

type listRowReq struct {
	Title       string `json:"title"`
	RowID       string `json:"rowId"`
	Description  string `json:"description"`
}

type listSectionReq struct {
	Title string       `json:"title"`
	Rows  []listRowReq `json:"rows"`
}

type carouselCardReq struct {
	HeaderTitle string                 `json:"headerTitle"`
	ImageURL    string                 `json:"imageUrl"`
	ImageData   string                 `json:"imageData"` // base64 / data URI
	Body        string                 `json:"body"`
	Footer      string                 `json:"footer"`
	Buttons     []interactiveButtonReq `json:"buttons"`
}

// ── Shared helpers ────────────────────────────────────────────────────────────

// nativeFlowButtons translates our button shape into the native_flow buttons
// (name + buttonParamsJSON) WhatsApp expects, identical to InfiniteAPI's mapping.
func nativeFlowButtons(buttons []interactiveButtonReq) []*waE2E.InteractiveMessage_NativeFlowMessage_NativeFlowButton {
	out := make([]*waE2E.InteractiveMessage_NativeFlowMessage_NativeFlowButton, 0, len(buttons))
	for i, b := range buttons {
		var name string
		var params map[string]string
		switch strings.ToLower(b.Type) {
		case "url":
			name = "cta_url"
			params = map[string]string{"display_text": b.DisplayText, "url": b.Value, "merchant_url": b.Value}
		case "call":
			name = "cta_call"
			params = map[string]string{"display_text": b.DisplayText, "phone_number": b.Value}
		case "copy":
			name = "cta_copy"
			params = map[string]string{"display_text": b.DisplayText, "copy_code": b.Value}
		default: // reply
			name = "quick_reply"
			id := strings.TrimSpace(b.Value)
			if id == "" {
				id = fmt.Sprintf("btn_%d", i+1)
			}
			params = map[string]string{"display_text": b.DisplayText, "id": id}
		}
		raw, _ := json.Marshal(params)
		out = append(out, &waE2E.InteractiveMessage_NativeFlowMessage_NativeFlowButton{
			Name:             proto.String(name),
			ButtonParamsJSON: proto.String(string(raw)),
		})
	}
	return out
}

// mentionContextInfo monta o ContextInfo com os JIDs mencionados (menção
// fantasma em grupo). Retorna nil quando não há menções.
func mentionContextInfo(mentions []string) *waE2E.ContextInfo {
	if len(mentions) == 0 {
		return nil
	}
	jids := make([]string, 0, len(mentions))
	for _, m := range mentions {
		m = strings.TrimSpace(m)
		if m == "" {
			continue
		}
		if !strings.Contains(m, "@") {
			m += "@s.whatsapp.net"
		}
		jids = append(jids, m)
	}
	if len(jids) == 0 {
		return nil
	}
	return &waE2E.ContextInfo{MentionedJID: jids}
}

// wrapInteractive applies the ViewOnce + MessageContextInfo envelope WhatsApp
// requires for interactive/native-flow messages.
func wrapInteractive(im *waE2E.InteractiveMessage) *waE2E.Message {
	return &waE2E.Message{
		ViewOnceMessage: &waE2E.FutureProofMessage{
			Message: &waE2E.Message{
				MessageContextInfo: &waE2E.MessageContextInfo{
					DeviceListMetadata:        &waE2E.DeviceListMetadata{},
					DeviceListMetadataVersion: proto.Int32(2),
				},
				InteractiveMessage: im,
			},
		},
	}
}

// uploadImageMessage uploads image bytes and returns a ready ImageMessage for a
// carousel card header.
func uploadImageMessage(client *whatsmeow.Client, url, data string) (*waE2E.ImageMessage, error) {
	raw, mime, err := loadMediaBytes(url, data, "")
	if err != nil {
		return nil, err
	}
	if mime == "" {
		mime = "image/jpeg"
	}
	up, err := client.Upload(context.Background(), raw, whatsmeow.MediaImage)
	if err != nil {
		return nil, err
	}
	length := uint64(len(raw))
	return &waE2E.ImageMessage{
		Mimetype:      proto.String(mime),
		URL:           &up.URL,
		DirectPath:    &up.DirectPath,
		MediaKey:      up.MediaKey,
		FileEncSHA256: up.FileEncSHA256,
		FileSHA256:    up.FileSHA256,
		FileLength:    &length,
	}, nil
}

func sendText(client *whatsmeow.Client, jid types.JID, text string) (string, error) {
	resp, err := client.SendMessage(context.Background(), jid, &waE2E.Message{
		Conversation: proto.String(text),
	})
	return resp.ID, err
}

// ── Buttons ───────────────────────────────────────────────────────────────────

func HandleSendButtons(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string                 `json:"session"`
		To        string                 `json:"to"`
		Text      string                 `json:"text"`
		Footer    string                 `json:"footer"`
		Buttons   []interactiveButtonReq `json:"buttons"`
		Mentions  []string               `json:"mentions"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}
	jid, err := resolveUserJID(body.To)
	if err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid destination: "+err.Error())
		return
	}
	if len(body.Buttons) == 0 {
		errorResponse(w, http.StatusBadRequest, "at least one button is required")
		return
	}

	im := &waE2E.InteractiveMessage{
		Body: &waE2E.InteractiveMessage_Body{Text: proto.String(body.Text)},
		InteractiveMessage: &waE2E.InteractiveMessage_NativeFlowMessage_{
			NativeFlowMessage: &waE2E.InteractiveMessage_NativeFlowMessage{
				Buttons:        nativeFlowButtons(body.Buttons),
				MessageVersion: proto.Int32(3),
			},
		},
	}
	if body.Footer != "" {
		im.Footer = &waE2E.InteractiveMessage_Footer{Text: proto.String(body.Footer)}
	}
	if ctx := mentionContextInfo(body.Mentions); ctx != nil {
		im.ContextInfo = ctx
	}

	resp, err := client.SendMessage(context.Background(), jid, wrapInteractive(im))
	if err == nil {
		jsonResponse(w, http.StatusOK, map[string]interface{}{
			"success": true, "status": "sent", "kind": "buttons", "messageId": resp.ID,
		})
		return
	}

	// Fallback: numbered text.
	id, ferr := sendText(client, jid, buttonsFallbackText(body.Text, body.Footer, body.Buttons))
	if ferr != nil {
		errorResponse(w, http.StatusInternalServerError, ferr.Error())
		return
	}
	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"success": true, "status": "sent_fallback", "kind": "buttons",
		"messageId": id, "fallbackReason": err.Error(),
	})
}

func buttonsFallbackText(text, footer string, buttons []interactiveButtonReq) string {
	var sb strings.Builder
	sb.WriteString(text)
	sb.WriteString("\n")
	for i, b := range buttons {
		sb.WriteString(fmt.Sprintf("\n%d. %s", i+1, b.DisplayText))
		switch strings.ToLower(b.Type) {
		case "url":
			sb.WriteString(" → " + b.Value)
		case "call":
			sb.WriteString(" → 📞 " + b.Value)
		case "copy":
			sb.WriteString(" → " + b.Value)
		}
	}
	if footer != "" {
		sb.WriteString("\n\n_" + footer + "_")
	}
	return sb.String()
}

// ── List ──────────────────────────────────────────────────────────────────────

func HandleSendList(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID  string           `json:"session"`
		To         string           `json:"to"`
		Text       string           `json:"text"`
		Title      string           `json:"title"`
		Footer     string           `json:"footer"`
		ButtonText string           `json:"buttonText"`
		Sections   []listSectionReq `json:"sections"`
		Mentions   []string         `json:"mentions"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}
	jid, err := resolveUserJID(body.To)
	if err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid destination: "+err.Error())
		return
	}
	if len(body.Sections) == 0 {
		errorResponse(w, http.StatusBadRequest, "at least one section is required")
		return
	}

	sections := make([]*waE2E.ListMessage_Section, 0, len(body.Sections))
	for si, sec := range body.Sections {
		rows := make([]*waE2E.ListMessage_Row, 0, len(sec.Rows))
		for ri, row := range sec.Rows {
			rowID := strings.TrimSpace(row.RowID)
			if rowID == "" {
				rowID = fmt.Sprintf("row_%d_%d", si+1, ri+1)
			}
			rows = append(rows, &waE2E.ListMessage_Row{
				Title:       proto.String(row.Title),
				Description: optString(row.Description),
				RowID:       proto.String(rowID),
			})
		}
		sections = append(sections, &waE2E.ListMessage_Section{
			Title: optString(sec.Title),
			Rows:  rows,
		})
	}

	buttonText := body.ButtonText
	if buttonText == "" {
		buttonText = "Ver opções"
	}

	lm := &waE2E.ListMessage{
		Title:       optString(body.Title),
		Description: proto.String(body.Text),
		ButtonText:  proto.String(buttonText),
		ListType:    waE2E.ListMessage_SINGLE_SELECT.Enum(),
		Sections:    sections,
		FooterText:  optString(body.Footer),
	}
	if ctx := mentionContextInfo(body.Mentions); ctx != nil {
		lm.ContextInfo = ctx
	}

	resp, err := client.SendMessage(context.Background(), jid, &waE2E.Message{ListMessage: lm})
	if err == nil {
		jsonResponse(w, http.StatusOK, map[string]interface{}{
			"success": true, "status": "sent", "kind": "list", "messageId": resp.ID,
		})
		return
	}

	id, ferr := sendText(client, jid, listFallbackText(body.Text, body.Footer, body.Sections))
	if ferr != nil {
		errorResponse(w, http.StatusInternalServerError, ferr.Error())
		return
	}
	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"success": true, "status": "sent_fallback", "kind": "list",
		"messageId": id, "fallbackReason": err.Error(),
	})
}

func listFallbackText(text, footer string, sections []listSectionReq) string {
	var sb strings.Builder
	sb.WriteString(text)
	sb.WriteString("\n")
	for _, sec := range sections {
		if sec.Title != "" {
			sb.WriteString("\n*" + sec.Title + "*")
		}
		for i, row := range sec.Rows {
			sb.WriteString(fmt.Sprintf("\n%d. %s", i+1, row.Title))
			if row.Description != "" {
				sb.WriteString(" — " + row.Description)
			}
		}
		sb.WriteString("\n")
	}
	if footer != "" {
		sb.WriteString("\n_" + footer + "_")
	}
	return sb.String()
}

// ── Carousel ──────────────────────────────────────────────────────────────────

func HandleSendCarousel(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string            `json:"session"`
		To        string            `json:"to"`
		Cards     []carouselCardReq `json:"cards"`
		Mentions  []string          `json:"mentions"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}
	jid, err := resolveUserJID(body.To)
	if err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid destination: "+err.Error())
		return
	}
	if len(body.Cards) < 2 {
		errorResponse(w, http.StatusBadRequest, "carousel requires at least 2 cards")
		return
	}

	cards := make([]*waE2E.InteractiveMessage, 0, len(body.Cards))
	for _, c := range body.Cards {
		card := &waE2E.InteractiveMessage{
			Body: &waE2E.InteractiveMessage_Body{Text: proto.String(c.Body)},
			InteractiveMessage: &waE2E.InteractiveMessage_NativeFlowMessage_{
				NativeFlowMessage: &waE2E.InteractiveMessage_NativeFlowMessage{
					Buttons:        nativeFlowButtons(c.Buttons),
					MessageVersion: proto.Int32(3),
				},
			},
		}
		if c.Footer != "" {
			card.Footer = &waE2E.InteractiveMessage_Footer{Text: proto.String(c.Footer)}
		}
		header := &waE2E.InteractiveMessage_Header{
			Title:              optString(c.HeaderTitle),
			HasMediaAttachment: proto.Bool(false),
		}
		if c.ImageURL != "" || c.ImageData != "" {
			img, ierr := uploadImageMessage(client, c.ImageURL, c.ImageData)
			if ierr == nil {
				header.HasMediaAttachment = proto.Bool(true)
				header.Media = &waE2E.InteractiveMessage_Header_ImageMessage{ImageMessage: img}
			}
		}
		card.Header = header
		cards = append(cards, card)
	}

	im := &waE2E.InteractiveMessage{
		Body: &waE2E.InteractiveMessage_Body{Text: proto.String(" ")},
		InteractiveMessage: &waE2E.InteractiveMessage_CarouselMessage_{
			CarouselMessage: &waE2E.InteractiveMessage_CarouselMessage{
				Cards:          cards,
				MessageVersion: proto.Int32(1),
			},
		},
	}
	if ctx := mentionContextInfo(body.Mentions); ctx != nil {
		im.ContextInfo = ctx
	}

	resp, err := client.SendMessage(context.Background(), jid, wrapInteractive(im))
	if err == nil {
		jsonResponse(w, http.StatusOK, map[string]interface{}{
			"success": true, "status": "sent", "kind": "carousel", "messageId": resp.ID,
		})
		return
	}

	// Fallback: each card as a text message (with image if present).
	var lastID string
	for _, c := range body.Cards {
		if c.ImageURL != "" || c.ImageData != "" {
			if img, ierr := uploadImageMessage(client, c.ImageURL, c.ImageData); ierr == nil {
				img.Caption = optString(carouselCardFallbackText(c))
				if mResp, mErr := client.SendMessage(context.Background(), jid, &waE2E.Message{ImageMessage: img}); mErr == nil {
					lastID = mResp.ID
					continue
				}
			}
		}
		if id, tErr := sendText(client, jid, carouselCardFallbackText(c)); tErr == nil {
			lastID = id
		}
	}
	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"success": true, "status": "sent_fallback", "kind": "carousel",
		"messageId": lastID, "fallbackReason": err.Error(),
	})
}

func carouselCardFallbackText(c carouselCardReq) string {
	var sb strings.Builder
	if c.HeaderTitle != "" {
		sb.WriteString("*" + c.HeaderTitle + "*\n\n")
	}
	sb.WriteString(c.Body)
	for _, b := range c.Buttons {
		switch strings.ToLower(b.Type) {
		case "url":
			sb.WriteString("\n🔗 " + b.DisplayText + ": " + b.Value)
		case "call":
			sb.WriteString("\n📞 " + b.DisplayText + ": " + b.Value)
		default:
			sb.WriteString("\n• " + b.DisplayText)
		}
	}
	if c.Footer != "" {
		sb.WriteString("\n\n_" + c.Footer + "_")
	}
	return sb.String()
}
