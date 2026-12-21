package main

import (
	"encoding/json"
	"net/http"
	"strings"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
)

// HandleContactAvatar returns the profile picture URL for a contact.
// GET /contacts/avatar?session=<id>&jid=<user jid>
// Responds {"url": null} when the contact has no photo or privacy blocks it —
// callers treat the avatar as best-effort.
func HandleContactAvatar(w http.ResponseWriter, r *http.Request) {
	sessionID := r.URL.Query().Get("session")
	jidStr := r.URL.Query().Get("jid")
	if sessionID == "" || jidStr == "" {
		errorResponse(w, http.StatusBadRequest, "Missing session or jid parameter")
		return
	}

	client := GetClient(sessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	jid, err := types.ParseJID(jidStr)
	if err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid jid: "+err.Error())
		return
	}

	pic, err := client.GetProfilePictureInfo(r.Context(), jid, &whatsmeow.GetProfilePictureParams{})
	if err != nil || pic == nil {
		jsonResponse(w, http.StatusOK, map[string]interface{}{"url": nil})
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"url": pic.URL,
		"id":  pic.ID,
	})
}

// HandleCheckNumbers verifies whether phone numbers are registered on
// WhatsApp. POST /contacts/check {session, numbers: ["55..","55.."]}.
// Responds {results: [{query, jid, exists}]}. Números com "+" sao adicionados
// pelo whatsmeow; o backend ja manda os candidatos (com/sem 9o digito).
func HandleCheckNumbers(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SessionID string   `json:"session"`
		Numbers   []string `json:"numbers"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid payload")
		return
	}
	if len(body.Numbers) == 0 {
		errorResponse(w, http.StatusBadRequest, "numbers (array) required")
		return
	}

	client := GetClient(body.SessionID)
	if client == nil || !client.IsConnected() {
		errorResponse(w, http.StatusUnauthorized, "Session not connected")
		return
	}

	// IsOnWhatsApp exige "+" no inicio de cada telefone.
	phones := make([]string, 0, len(body.Numbers))
	for _, n := range body.Numbers {
		n = strings.TrimSpace(n)
		if n == "" {
			continue
		}
		if !strings.HasPrefix(n, "+") {
			n = "+" + n
		}
		phones = append(phones, n)
	}

	resp, err := client.IsOnWhatsApp(r.Context(), phones)
	if err != nil {
		errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	results := make([]map[string]interface{}, 0, len(resp))
	for _, item := range resp {
		results = append(results, map[string]interface{}{
			"query":  item.Query,
			"jid":    item.JID.String(),
			"exists": item.IsIn,
		})
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{"results": results})
}

// HandleResolveLid maps a @lid JID to the contact's real phone number using
// the LID→PN store kept by whatsmeow.
// GET /contacts/resolve-lid?session=<id>&jid=<lid jid>
// Responds {"pn": null} when the mapping is unknown.
func HandleResolveLid(w http.ResponseWriter, r *http.Request) {
	sessionID := r.URL.Query().Get("session")
	jidStr := r.URL.Query().Get("jid")
	if sessionID == "" || jidStr == "" {
		errorResponse(w, http.StatusBadRequest, "Missing session or jid parameter")
		return
	}

	client := GetClient(sessionID)
	if client == nil {
		errorResponse(w, http.StatusUnauthorized, "Session not found")
		return
	}

	lid, err := types.ParseJID(jidStr)
	if err != nil {
		errorResponse(w, http.StatusBadRequest, "Invalid jid: "+err.Error())
		return
	}

	pn, err := client.Store.LIDs.GetPNForLID(r.Context(), lid)
	if err != nil || pn.IsEmpty() {
		jsonResponse(w, http.StatusOK, map[string]interface{}{"pn": nil})
		return
	}

	jsonResponse(w, http.StatusOK, map[string]interface{}{"pn": pn.User})
}
