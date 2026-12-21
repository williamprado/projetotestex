package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
)

// resolveUserJID turns a raw number or full JID into a user JID.
func resolveUserJID(to string) (types.JID, error) {
	if strings.Contains(to, "@") {
		return types.ParseJID(to)
	}
	return types.ParseJID(to + "@s.whatsapp.net")
}

func HandleSendMessage(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string `json:"session"`
		To        string `json:"to"`
		Text      string `json:"text"`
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

	msg := &waE2E.Message{Conversation: proto.String(body.Text)}

	resp, err := client.SendMessage(context.Background(), jid, msg)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"success":   true,
		"status":    "sent",
		"messageId": resp.ID,
		"timestamp": resp.Timestamp,
	})
}

// HandleSendMedia uploads media (from a base64 payload or a URL) and sends it
// as the appropriate message type. Body:
//
//	{ "session", "to", "mediaType"?, "mimetype"?, "filename"?, "caption"?,
//	  "url"?, "data"?(base64), "ptt"? }
func HandleSendMedia(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string `json:"session"`
		To        string `json:"to"`
		MediaType string `json:"mediaType"` // image | video | audio | document
		Mimetype  string `json:"mimetype"`
		FileName  string `json:"filename"`
		Caption   string `json:"caption"`
		URL       string `json:"url"`
		Data      string `json:"data"` // base64 (optionally a data: URI)
		PTT       bool   `json:"ptt"`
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

	data, detectedMime, err := loadMediaBytes(body.URL, body.Data, body.Mimetype)
	if err != nil {
		errorResponse(w, http.StatusBadRequest, err.Error())
		return
	}
	mimetype := firstNonEmpty(body.Mimetype, detectedMime, "application/octet-stream")
	mediaType := strings.ToLower(firstNonEmpty(body.MediaType, mediaTypeFromMime(mimetype)))

	waType, ok := whatsmeowMediaType(mediaType)
	if !ok {
		errorResponse(w, http.StatusBadRequest, "Unsupported mediaType: "+mediaType)
		return
	}

	upload, err := client.Upload(context.Background(), data, waType)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, "Upload failed: "+err.Error())
		return
	}

	msg := buildMediaMessage(mediaType, upload, mimetype, body.Caption, body.FileName, uint64(len(data)), body.PTT)

	resp, err := client.SendMessage(context.Background(), jid, msg)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"success":   true,
		"status":    "sent",
		"messageId": resp.ID,
		"timestamp": resp.Timestamp,
		"mediaType": mediaType,
	})
}

// ── helpers ──────────────────────────────────────────────────────────────────

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

// loadMediaBytes resolves the media payload from inline base64 (`data`) or a
// remote `url`. Returns the bytes and a best-effort mime type.
func loadMediaBytes(url, data, hintMime string) ([]byte, string, error) {
	if strings.TrimSpace(data) != "" {
		raw := data
		mime := hintMime
		if strings.HasPrefix(raw, "data:") {
			// data:<mime>;base64,<payload>
			if idx := strings.Index(raw, ","); idx != -1 {
				header := raw[5:idx]
				if semi := strings.Index(header, ";"); semi != -1 {
					mime = header[:semi]
				}
				raw = raw[idx+1:]
			}
		}
		decoded, err := base64.StdEncoding.DecodeString(strings.TrimSpace(raw))
		if err != nil {
			return nil, "", fmt.Errorf("invalid base64 data: %w", err)
		}
		return decoded, mime, nil
	}

	if strings.TrimSpace(url) != "" {
		hc := &http.Client{Timeout: 30 * time.Second}
		resp, err := hc.Get(url)
		if err != nil {
			return nil, "", fmt.Errorf("failed to fetch media url: %w", err)
		}
		defer resp.Body.Close()
		if resp.StatusCode >= 400 {
			return nil, "", fmt.Errorf("media url returned status %d", resp.StatusCode)
		}
		buf, err := io.ReadAll(io.LimitReader(resp.Body, 100<<20)) // 100 MB cap
		if err != nil {
			return nil, "", fmt.Errorf("failed to read media url: %w", err)
		}
		return buf, resp.Header.Get("Content-Type"), nil
	}

	return nil, "", fmt.Errorf("either 'data' (base64) or 'url' is required")
}

func mediaTypeFromMime(mime string) string {
	switch {
	case strings.HasPrefix(mime, "image/"):
		return "image"
	case strings.HasPrefix(mime, "video/"):
		return "video"
	case strings.HasPrefix(mime, "audio/"):
		return "audio"
	default:
		return "document"
	}
}

func whatsmeowMediaType(mediaType string) (whatsmeow.MediaType, bool) {
	switch mediaType {
	case "image":
		return whatsmeow.MediaImage, true
	case "video":
		return whatsmeow.MediaVideo, true
	case "audio":
		return whatsmeow.MediaAudio, true
	case "document":
		return whatsmeow.MediaDocument, true
	default:
		return "", false
	}
}

func buildMediaMessage(
	mediaType string,
	up whatsmeow.UploadResponse,
	mimetype, caption, fileName string,
	fileLength uint64,
	ptt bool,
) *waE2E.Message {
	switch mediaType {
	case "image":
		return &waE2E.Message{ImageMessage: &waE2E.ImageMessage{
			Caption:       optString(caption),
			Mimetype:      proto.String(mimetype),
			URL:           &up.URL,
			DirectPath:    &up.DirectPath,
			MediaKey:      up.MediaKey,
			FileEncSHA256: up.FileEncSHA256,
			FileSHA256:    up.FileSHA256,
			FileLength:    &fileLength,
		}}
	case "video":
		return &waE2E.Message{VideoMessage: &waE2E.VideoMessage{
			Caption:       optString(caption),
			Mimetype:      proto.String(mimetype),
			URL:           &up.URL,
			DirectPath:    &up.DirectPath,
			MediaKey:      up.MediaKey,
			FileEncSHA256: up.FileEncSHA256,
			FileSHA256:    up.FileSHA256,
			FileLength:    &fileLength,
		}}
	case "audio":
		return &waE2E.Message{AudioMessage: &waE2E.AudioMessage{
			Mimetype:      proto.String(mimetype),
			PTT:           proto.Bool(ptt),
			URL:           &up.URL,
			DirectPath:    &up.DirectPath,
			MediaKey:      up.MediaKey,
			FileEncSHA256: up.FileEncSHA256,
			FileSHA256:    up.FileSHA256,
			FileLength:    &fileLength,
		}}
	default: // document
		return &waE2E.Message{DocumentMessage: &waE2E.DocumentMessage{
			Caption:       optString(caption),
			Mimetype:      proto.String(mimetype),
			FileName:      optString(firstNonEmpty(fileName, "file")),
			Title:         optString(firstNonEmpty(fileName, "file")),
			URL:           &up.URL,
			DirectPath:    &up.DirectPath,
			MediaKey:      up.MediaKey,
			FileEncSHA256: up.FileEncSHA256,
			FileSHA256:    up.FileSHA256,
			FileLength:    &fileLength,
		}}
	}
}

func optString(v string) *string {
	if v == "" {
		return nil
	}
	return proto.String(v)
}
