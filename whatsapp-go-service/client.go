package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"sync"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/store"
	"go.mau.fi/whatsmeow/store/sqlstore"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	waLog "go.mau.fi/whatsmeow/util/log"
	_ "modernc.org/sqlite"
)

var (
	clientsMap = make(map[string]*whatsmeow.Client)
	qrMap      = make(map[string]string)
	clientsMu  sync.RWMutex
	dbStore    *sqlstore.Container
	rawDB      *sql.DB
)

// logLevel returns the configured log level, defaulting to INFO.
func logLevel() string {
	if l := os.Getenv("LOG_LEVEL"); l != "" {
		return l
	}
	return "INFO"
}

// InitStore opens the SQLite store with a pure-Go driver (no CGO required),
// runs the whatsmeow schema upgrade and ensures the session-mapping table exists.
func InitStore(dbPath string) {
	dbLog := waLog.Stdout("Database", logLevel(), true)

	// modernc.org/sqlite uses `_pragma=...` DSN params (not mattn's `_foreign_keys=on`).
	// foreign_keys must be ON or whatsmeow's Upgrade() refuses to run.
	dsn := fmt.Sprintf(
		"file:%s?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)",
		dbPath,
	)

	var err error
	rawDB, err = sql.Open("sqlite", dsn)
	if err != nil {
		log.Fatalf("Failed to open database: %v", err)
	}

	dbStore = sqlstore.NewWithDB(rawDB, "sqlite", dbLog)
	if err := dbStore.Upgrade(context.Background()); err != nil {
		log.Fatalf("Failed to upgrade whatsmeow store: %v", err)
	}

	if err := initSessionMap(context.Background()); err != nil {
		log.Fatalf("Failed to init session map: %v", err)
	}
}

// ── Session ⇄ Device mapping ────────────────────────────────────────────────
// whatsmeow stores devices keyed by JID. To support multiple sessions and to
// reconnect the right device after a restart, we keep a small table mapping our
// external sessionID to the paired device JID.

func initSessionMap(ctx context.Context) error {
	_, err := rawDB.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS am_session_map (
			session_id TEXT PRIMARY KEY,
			jid        TEXT NOT NULL,
			updated_at INTEGER NOT NULL
		)`)
	return err
}

func saveSessionJID(ctx context.Context, sessionID string, jid types.JID) {
	if jid.IsEmpty() {
		return
	}
	_, err := rawDB.ExecContext(ctx, `
		INSERT INTO am_session_map (session_id, jid, updated_at)
		VALUES (?, ?, ?)
		ON CONFLICT(session_id) DO UPDATE SET jid = excluded.jid, updated_at = excluded.updated_at`,
		sessionID, jid.String(), time.Now().Unix())
	if err != nil {
		log.Printf("[session] failed to persist mapping for %q: %v", sessionID, err)
	}
}

func getSessionJID(ctx context.Context, sessionID string) (types.JID, bool) {
	var jidStr string
	err := rawDB.QueryRowContext(ctx,
		`SELECT jid FROM am_session_map WHERE session_id = ?`, sessionID).Scan(&jidStr)
	if err != nil {
		return types.JID{}, false
	}
	jid, err := types.ParseJID(jidStr)
	if err != nil {
		return types.JID{}, false
	}
	return jid, true
}

func removeSessionJID(ctx context.Context, sessionID string) {
	if _, err := rawDB.ExecContext(ctx,
		`DELETE FROM am_session_map WHERE session_id = ?`, sessionID); err != nil {
		log.Printf("[session] failed to delete mapping for %q: %v", sessionID, err)
	}
}

// deviceForSession returns the persisted device for a session if it exists,
// otherwise a brand-new device (which will require QR pairing).
func deviceForSession(ctx context.Context, sessionID string) (*store.Device, error) {
	if jid, ok := getSessionJID(ctx, sessionID); ok {
		dev, err := dbStore.GetDevice(ctx, jid)
		if err != nil {
			return nil, err
		}
		if dev != nil {
			return dev, nil
		}
	}
	return dbStore.NewDevice(), nil
}

// ── Client registry ─────────────────────────────────────────────────────────

func GetClient(sessionID string) *whatsmeow.Client {
	clientsMu.RLock()
	defer clientsMu.RUnlock()
	return clientsMap[sessionID]
}

func StoreClient(sessionID string, client *whatsmeow.Client) {
	clientsMu.Lock()
	defer clientsMu.Unlock()
	clientsMap[sessionID] = client
}

func RemoveClient(sessionID string) {
	clientsMu.Lock()
	defer clientsMu.Unlock()
	delete(clientsMap, sessionID)
}

// ── Event handling + webhook dispatch ────────────────────────────────────────

func dispatchWebhook(sessionID, event string, data interface{}) {
	url := os.Getenv("WEBHOOK_URL")
	if url == "" {
		return // outbound webhooks disabled until a URL is configured
	}

	payload := map[string]interface{}{
		"session": sessionID,
		"event":   event,
		"data":    data,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return
	}

	go func() {
		req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(body))
		if err != nil {
			return
		}
		req.Header.Set("Content-Type", "application/json")
		if tok := os.Getenv("WEBHOOK_TOKEN"); tok != "" {
			req.Header.Set("Authorization", "Bearer "+tok)
		}
		// payloads com mídia (base64) podem passar de dezenas de MB
		hc := &http.Client{Timeout: 60 * time.Second}
		resp, err := hc.Do(req)
		if err != nil {
			log.Printf("[webhook] %s dispatch failed: %v", event, err)
			return
		}
		_ = resp.Body.Close()
	}()
}

func handleEvent(sessionID string, client *whatsmeow.Client, evt interface{}) {
	ctx := context.Background()
	switch v := evt.(type) {
	case *events.PairSuccess:
		saveSessionJID(ctx, sessionID, v.ID)
		clientsMu.Lock()
		delete(qrMap, sessionID)
		clientsMu.Unlock()
		dispatchWebhook(sessionID, "pair_success", map[string]interface{}{"jid": v.ID.String()})
	case *events.Connected:
		clientsMu.Lock()
		delete(qrMap, sessionID)
		clientsMu.Unlock()
		if client.Store.ID != nil {
			saveSessionJID(ctx, sessionID, *client.Store.ID)
		}
		dispatchWebhook(sessionID, "connected", map[string]interface{}{})
	case *events.Disconnected:
		dispatchWebhook(sessionID, "disconnected", map[string]interface{}{})
	case *events.LoggedOut:
		removeSessionJID(ctx, sessionID)
		dispatchWebhook(sessionID, "logged_out", map[string]interface{}{"onConnect": v.OnConnect})
	case *events.Message:
		if reply := extractInteractiveReply(v.Message); reply != nil {
			log.Printf("[interactive] session=%q reply type=%s id=%s title=%s",
				sessionID, reply.Type, reply.ID, reply.Title)
			dispatchWebhook(sessionID, "interactive_response", reply)
		}
		// Mesmo shape de antes (Info/Message no topo) + "Media" com o binário
		// baixado em base64 quando a mensagem carrega mídia (F2b).
		payload := map[string]interface{}{
			"Info":    v.Info,
			"Message": v.Message,
		}
		if media := downloadMediaPayload(sessionID, client, v.Message); media != nil {
			payload["Media"] = media
		}
		dispatchWebhook(sessionID, "message", payload)
	case *events.GroupInfo:
		// Only changes with explicit joins are live participant notifications.
		// GetJoinedGroups/JoinedGroup snapshots must never import whole rosters.
		if len(v.Join) > 0 {
			participants := make([]string, 0, len(v.Join))
			for _, participant := range v.Join {
				participants = append(participants, participant.String())
			}
			dispatchWebhook(sessionID, "group_participants", map[string]interface{}{
				"chat": v.JID.String(), "action": "add", "participants": participants,
				"id": v.Timestamp.UTC().Format(time.RFC3339Nano) + ":" + v.ParticipantVersionID,
			})
		}
	case *events.Receipt:
		dispatchWebhook(sessionID, "receipt", v)
	}
}

// maxWebhookMediaBytes limita o binário embutido no webhook (base64 no JSON).
// Acima disso a mensagem segue sem mídia — o painel mostra o rótulo/caption.
const maxWebhookMediaBytes = 48 << 20 // 48 MiB

// downloadMediaPayload baixa a mídia de uma mensagem inbound e devolve o
// payload pronto para o webhook (base64 + mimetype + filename). Retorna nil
// para mensagens sem mídia ou quando o download falha — nunca bloqueia o
// pipeline de mensagens.
func downloadMediaPayload(sessionID string, client *whatsmeow.Client, m *waE2E.Message) map[string]interface{} {
	if m == nil {
		return nil
	}

	var mimetype, filename string
	switch {
	case m.GetImageMessage() != nil:
		mimetype = m.GetImageMessage().GetMimetype()
	case m.GetAudioMessage() != nil:
		mimetype = m.GetAudioMessage().GetMimetype()
	case m.GetVideoMessage() != nil:
		mimetype = m.GetVideoMessage().GetMimetype()
	case m.GetDocumentMessage() != nil:
		mimetype = m.GetDocumentMessage().GetMimetype()
		filename = m.GetDocumentMessage().GetFileName()
	case m.GetStickerMessage() != nil:
		mimetype = m.GetStickerMessage().GetMimetype()
	default:
		return nil
	}

	data, err := client.DownloadAny(context.Background(), m)
	if err != nil {
		log.Printf("[media] session=%q download failed: %v", sessionID, err)
		return nil
	}
	if len(data) == 0 || len(data) > maxWebhookMediaBytes {
		log.Printf("[media] session=%q skipped (size=%d bytes)", sessionID, len(data))
		return nil
	}

	return map[string]interface{}{
		"base64":   base64.StdEncoding.EncodeToString(data),
		"mimetype": mimetype,
		"filename": filename,
		"size":     len(data),
	}
}

// interactiveReply is the normalized form of a button/list/carousel reply.
type interactiveReply struct {
	Type  string `json:"type"`
	ID    string `json:"id,omitempty"`
	Title string `json:"title,omitempty"`
}

// extractInteractiveReply pulls a normalized reply out of an inbound message,
// covering quick-reply buttons, list selections, native-flow (cta) replies and
// template button replies. Returns nil for ordinary messages.
func extractInteractiveReply(m *waE2E.Message) *interactiveReply {
	if m == nil {
		return nil
	}
	if br := m.GetButtonsResponseMessage(); br != nil {
		return &interactiveReply{Type: "buttons_reply", ID: br.GetSelectedButtonID()}
	}
	if lr := m.GetListResponseMessage(); lr != nil {
		return &interactiveReply{
			Type:  "list_reply",
			ID:    lr.GetSingleSelectReply().GetSelectedRowID(),
			Title: lr.GetTitle(),
		}
	}
	if ir := m.GetInteractiveResponseMessage(); ir != nil {
		if nf := ir.GetNativeFlowResponseMessage(); nf != nil {
			return &interactiveReply{
				Type:  "native_flow_reply",
				ID:    nf.GetParamsJSON(),
				Title: nf.GetName(),
			}
		}
		return &interactiveReply{Type: "interactive_reply"}
	}
	if tr := m.GetTemplateButtonReplyMessage(); tr != nil {
		return &interactiveReply{
			Type:  "template_reply",
			ID:    tr.GetSelectedID(),
			Title: tr.GetSelectedDisplayText(),
		}
	}
	return nil
}

// ── Session lifecycle ────────────────────────────────────────────────────────

func StartSession(sessionID string) error {
	ctx := context.Background()

	if existing := GetClient(sessionID); existing != nil && existing.IsConnected() {
		return nil
	}

	deviceStore, err := deviceForSession(ctx, sessionID)
	if err != nil {
		return err
	}

	clientLog := waLog.Stdout("Client/"+sessionID, logLevel(), true)
	client := whatsmeow.NewClient(deviceStore, clientLog)
	client.AddEventHandler(func(evt interface{}) {
		handleEvent(sessionID, client, evt)
	})
	StoreClient(sessionID, client)

	if client.Store.ID == nil {
		// New device → needs QR pairing.
		qrChan, _ := client.GetQRChannel(ctx)
		if err := client.Connect(); err != nil {
			return err
		}
		go func() {
			for evt := range qrChan {
				switch evt.Event {
				case "code":
					clientsMu.Lock()
					qrMap[sessionID] = evt.Code
					clientsMu.Unlock()
				default:
					// success / timeout / error → no QR to expose anymore
					clientsMu.Lock()
					delete(qrMap, sessionID)
					clientsMu.Unlock()
				}
			}
		}()
		return nil
	}

	// Already paired → just reconnect.
	if err := client.Connect(); err != nil {
		return err
	}
	saveSessionJID(ctx, sessionID, *client.Store.ID)
	return nil
}

// RestoreSessions reconnects every previously paired session on startup.
func RestoreSessions() {
	ctx := context.Background()
	rows, err := rawDB.QueryContext(ctx, `SELECT session_id FROM am_session_map`)
	if err != nil {
		log.Printf("[restore] query failed: %v", err)
		return
	}
	defer rows.Close()

	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err == nil {
			ids = append(ids, id)
		}
	}

	for _, id := range ids {
		if err := StartSession(id); err != nil {
			log.Printf("[restore] session %q failed: %v", id, err)
			continue
		}
		log.Printf("[restore] session %q reconnecting", id)
	}
}

func LogoutSession(sessionID string) error {
	ctx := context.Background()
	client := GetClient(sessionID)
	if client != nil {
		if client.Store.ID != nil {
			_ = client.Logout(ctx)
		}
		client.Disconnect()
		RemoveClient(sessionID)
	}
	clientsMu.Lock()
	delete(qrMap, sessionID)
	clientsMu.Unlock()
	removeSessionJID(ctx, sessionID)
	return nil
}
