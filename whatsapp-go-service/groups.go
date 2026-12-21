package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/gorilla/mux"
	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
)

// Authenticated by the existing service middleware. Session is resolved server-side.
func HandleGroupLifecycle(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Session string `json:"session"`
		GroupID string `json:"group_id"`
		Code    string `json:"code"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}
	client := GetClient(body.Session)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	if strings.HasSuffix(r.URL.Path, "/join") {
		if !regexp.MustCompile(`^[A-Za-z0-9_-]{20,24}$`).MatchString(body.Code) {
			errorResponse(w, http.StatusBadRequest, "Invalid invite code")
			return
		}
		jid, err := client.JoinGroupWithLink(ctx, "https://chat.whatsapp.com/"+body.Code)
		if err != nil {
			errorResponse(w, http.StatusBadGateway, "WhatsApp did not confirm the invitation")
			return
		}
		jsonResponse(w, http.StatusOK, map[string]interface{}{"jid": jid.String()})
		return
	}
	if !regexp.MustCompile(`^\d+(-\d+)?@g\.us$`).MatchString(body.GroupID) {
		errorResponse(w, http.StatusBadRequest, "Invalid group")
		return
	}
	jid, err := types.ParseJID(body.GroupID)
	if err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid group")
		return
	}
	if err = client.LeaveGroup(ctx, jid); err != nil {
		errorResponse(w, http.StatusBadGateway, "WhatsApp did not confirm leaving the group")
		return
	}
	jsonResponse(w, http.StatusOK, map[string]interface{}{"success": true})
}

func HandleGetGroups(w http.ResponseWriter, r *http.Request) {
	sessionID := r.URL.Query().Get("session")
	client := GetClient(sessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	groups, err := client.GetJoinedGroups(context.Background())
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"groups": groups,
	})
}

func HandleGroupAnnouncement(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Session string `json:"session"`
		GroupID string `json:"group_id"`
		Enabled bool   `json:"enabled"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil || !regexp.MustCompile(`^\d+(-\d+)?@g\.us$`).MatchString(body.GroupID) {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}
	client := GetClient(body.Session)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	jid, _ := types.ParseJID(body.GroupID)
	if err := client.SetGroupAnnounce(ctx, jid, body.Enabled); err != nil {
		errorResponse(w, http.StatusBadGateway, "WhatsApp did not confirm the group setting")
		return
	}
	jsonResponse(w, http.StatusOK, map[string]interface{}{"success": true})
}

// resolvePhoneNumbers preenche PhoneNumber dos participantes quando o grupo
// usa endereçamento LID e o servidor não mandou o par PN — sem isso o painel
// mostra `...@lid` em vez do telefone e o cruzamento contato/lead falha.
// Lookup local (Store.LIDs, SQLite), best-effort.
func resolvePhoneNumbers(ctx context.Context, client *whatsmeow.Client, participants []types.GroupParticipant) {
	for i := range participants {
		p := &participants[i]
		if !p.PhoneNumber.IsEmpty() || p.JID.Server != types.HiddenUserServer {
			continue
		}
		if pn, err := client.Store.LIDs.GetPNForLID(ctx, p.JID); err == nil && !pn.IsEmpty() {
			p.PhoneNumber = pn
		}
	}
}

func HandleGetGroupInfo(w http.ResponseWriter, r *http.Request) {
	sessionID := r.URL.Query().Get("session")
	clientID := mux.Vars(r)["id"]
	client := GetClient(sessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	jid, _ := types.ParseJID(clientID + "@g.us")
	info, err := client.GetGroupInfo(context.Background(), jid)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	resolvePhoneNumbers(r.Context(), client, info.Participants)

	jsonResponse(w, http.StatusOK, info)
}

func HandleGetGroupMembers(w http.ResponseWriter, r *http.Request) {
	sessionID := r.URL.Query().Get("session")
	clientID := mux.Vars(r)["id"]
	client := GetClient(sessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	jid, _ := types.ParseJID(clientID + "@g.us")
	info, err := client.GetGroupInfo(context.Background(), jid)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	resolvePhoneNumbers(r.Context(), client, info.Participants)

	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"members": info.Participants,
	})
}

// buildTextMessage monta a mensagem de texto, com ContextInfo.MentionedJID
// quando há menções (menção real; "fantasma" = mentions sem @ no texto).
func buildTextMessage(text string, mentions []string) *waE2E.Message {
	if len(mentions) == 0 {
		return &waE2E.Message{Conversation: proto.String(text)}
	}
	normalized := make([]string, 0, len(mentions))
	for _, m := range mentions {
		m = strings.TrimSpace(m)
		if m == "" {
			continue
		}
		if !strings.Contains(m, "@") {
			m += "@s.whatsapp.net"
		}
		normalized = append(normalized, m)
	}
	return &waE2E.Message{
		ExtendedTextMessage: &waE2E.ExtendedTextMessage{
			Text:        proto.String(text),
			ContextInfo: &waE2E.ContextInfo{MentionedJID: normalized},
		},
	}
}

func HandleSendGroupMessage(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string   `json:"session"`
		To        string   `json:"to"`
		Text      string   `json:"text"`
		Mentions  []string `json:"mentions"`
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

	jid, _ := types.ParseJID(body.To + "@g.us")

	msg := buildTextMessage(body.Text, body.Mentions)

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

// HandleGroupMentionAll envia texto mencionando todos os participantes.
// POST /groups/mention-all {session, group_id, text, appendNames?}
func HandleGroupMentionAll(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID   string `json:"session"`
		GroupID     string `json:"group_id"`
		Text        string `json:"text"`
		AppendNames bool   `json:"appendNames"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}

	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	groupJid, _ := types.ParseJID(body.GroupID + "@g.us")
	info, err := client.GetGroupInfo(context.Background(), groupJid)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	mentions := make([]string, 0, len(info.Participants))
	for _, p := range info.Participants {
		mentions = append(mentions, p.JID.String())
	}

	text := body.Text
	if body.AppendNames {
		parts := make([]string, 0, len(mentions))
		for _, m := range mentions {
			parts = append(parts, "@"+strings.Split(m, "@")[0])
		}
		if len(parts) > 0 {
			text = strings.TrimSpace(text + "\n\n" + strings.Join(parts, " "))
		}
	}

	resp, err := client.SendMessage(context.Background(), groupJid, buildTextMessage(text, mentions))
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"success":   true,
		"messageId": resp.ID,
		"mentioned": len(mentions),
	})
}

// HandleSetGroupPhoto atualiza a foto do grupo a partir de JPEG em base64.
// POST /groups/photo {session, group_id, data}
func HandleSetGroupPhoto(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string `json:"session"`
		GroupID   string `json:"group_id"`
		Data      string `json:"data"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}
	if body.Data == "" {
		errorResponse(w, http.StatusBadRequest, "data (base64 JPEG) required")
		return
	}

	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	avatar, err := base64.StdEncoding.DecodeString(body.Data)
	if err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid base64 data")
		return
	}

	groupJid, _ := types.ParseJID(body.GroupID + "@g.us")
	pictureID, err := client.SetGroupPhoto(context.Background(), groupJid, avatar)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"success":   true,
		"pictureId": pictureID,
	})
}

// HandleSendPoll cria e envia enquete nativa para usuário ou grupo.
// POST /messages/poll {session, to, name, options, selectableCount}
func HandleSendPoll(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID       string   `json:"session"`
		To              string   `json:"to"`
		Name            string   `json:"name"`
		Options         []string `json:"options"`
		SelectableCount int      `json:"selectableCount"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}
	if body.Name == "" || len(body.Options) < 2 {
		errorResponse(w, http.StatusBadRequest, "name and at least 2 options required")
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

	selectable := body.SelectableCount
	if selectable < 1 {
		selectable = 1
	}
	if selectable > len(body.Options) {
		selectable = len(body.Options)
	}

	msg := client.BuildPollCreation(body.Name, body.Options, selectable)
	resp, err := client.SendMessage(context.Background(), jid, msg)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"success":   true,
		"messageId": resp.ID,
		"timestamp": resp.Timestamp,
	})
}

func HandlePromoteMember(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string `json:"session"`
		GroupID   string `json:"group_id"`
		MemberID  string `json:"member_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}

	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	groupJid, _ := types.ParseJID(body.GroupID + "@g.us")
	userJid := parseMemberJID(body.MemberID)

	_, err := client.UpdateGroupParticipants(
		context.Background(), groupJid, []types.JID{userJid}, whatsmeow.ParticipantChangePromote)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{"success": true, "status": "promoted"})
}

func HandleRemoveMember(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string `json:"session"`
		GroupID   string `json:"group_id"`
		MemberID  string `json:"member_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}

	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	groupJid, _ := types.ParseJID(body.GroupID + "@g.us")

	var userJid types.JID
	if strings.Contains(body.MemberID, "@") {
		userJid, _ = types.ParseJID(body.MemberID)
	} else {
		userJid = types.NewJID(body.MemberID, "s.whatsapp.net")
	}

	_, err := client.UpdateGroupParticipants(
		context.Background(), groupJid, []types.JID{userJid}, whatsmeow.ParticipantChangeRemove)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{"success": true, "status": "removed"})
}

func HandleGroupInvite(w http.ResponseWriter, r *http.Request) {
	sessionID := r.URL.Query().Get("session")
	groupID := r.URL.Query().Get("group_id")

	client := GetClient(sessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	groupJid, _ := types.ParseJID(groupID + "@g.us")
	link, err := client.GetGroupInviteLink(context.Background(), groupJid, false)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]string{
		"link": link,
	})
}

// ── Paridade com o provider do backend (Fase 1b) ─────────────────────────────

// parseMemberJID aceita número puro ou JID completo.
func parseMemberJID(raw string) types.JID {
	if strings.Contains(raw, "@") {
		jid, _ := types.ParseJID(raw)
		return jid
	}
	return types.NewJID(raw, "s.whatsapp.net")
}

func changeGroupParticipant(w http.ResponseWriter, r *http.Request, change whatsmeow.ParticipantChange, statusLabel string) {
	var body struct {
		SessionID string `json:"session"`
		GroupID   string `json:"group_id"`
		MemberID  string `json:"member_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}

	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	groupJid, _ := types.ParseJID(body.GroupID + "@g.us")
	userJid := parseMemberJID(body.MemberID)

	_, err := client.UpdateGroupParticipants(
		context.Background(), groupJid, []types.JID{userJid}, change)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{"success": true, "status": statusLabel})
}

func HandleDemoteMember(w http.ResponseWriter, r *http.Request) {
	changeGroupParticipant(w, r, whatsmeow.ParticipantChangeDemote, "demoted")
}

func HandleAddMember(w http.ResponseWriter, r *http.Request) {
	changeGroupParticipant(w, r, whatsmeow.ParticipantChangeAdd, "added")
}

func HandleSendGroupMedia(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string `json:"session"`
		GroupID   string `json:"group_id"`
		MediaType string `json:"mediaType"`
		Mimetype  string `json:"mimetype"`
		FileName  string `json:"filename"`
		Caption   string `json:"caption"`
		URL       string `json:"url"`
		Data      string `json:"data"`
		PTT       bool   `json:"ptt"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}

	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	groupJid, _ := types.ParseJID(body.GroupID + "@g.us")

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

	resp, err := client.SendMessage(context.Background(), groupJid, msg)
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

func HandleCreateGroup(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID    string   `json:"session"`
		Subject      string   `json:"subject"`
		Participants []string `json:"participants"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}

	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	participants := make([]types.JID, 0, len(body.Participants))
	for _, p := range body.Participants {
		participants = append(participants, parseMemberJID(p))
	}

	info, err := client.CreateGroup(context.Background(), whatsmeow.ReqCreateGroup{
		Name:         body.Subject,
		Participants: participants,
	})
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"group":   info,
		"id":      info.JID.String(),
	})
}

func HandleGroupSubject(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string `json:"session"`
		GroupID   string `json:"group_id"`
		Subject   string `json:"subject"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}

	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	groupJid, _ := types.ParseJID(body.GroupID + "@g.us")
	if err := client.SetGroupName(context.Background(), groupJid, body.Subject); err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{"success": true, "status": "updated"})
}

func HandleGroupDescription(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID   string `json:"session"`
		GroupID     string `json:"group_id"`
		Description string `json:"description"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}

	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	groupJid, _ := types.ParseJID(body.GroupID + "@g.us")
	if err := client.SetGroupDescription(context.Background(), groupJid, body.Description); err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{"success": true, "status": "updated"})
}

func HandleRevokeInvite(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string `json:"session"`
		GroupID   string `json:"group_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}

	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	groupJid, _ := types.ParseJID(body.GroupID + "@g.us")
	// reset=true revoga o link atual e devolve o novo
	link, err := client.GetGroupInviteLink(context.Background(), groupJid, true)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	jsonResponse(w, http.StatusOK, map[string]string{"link": link})
}
