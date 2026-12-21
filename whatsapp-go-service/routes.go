package main

import (
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"os"
	"strings"

	"github.com/gorilla/mux"
)

func SetupRoutes() *mux.Router {
	r := mux.NewRouter()

	r.Use(jsonContentTypeMiddleware)
	r.Use(authMiddleware)

	// Health (unauthenticated)
	r.HandleFunc("/health", HandleHealth).Methods("GET")

	// Session methods
	r.HandleFunc("/session/start", HandleSessionStart).Methods("POST")
	r.HandleFunc("/session/qr", HandleSessionQR).Methods("GET")
	r.HandleFunc("/session/logout", HandleSessionLogout).Methods("POST")
	r.HandleFunc("/session/status", HandleSessionStatus).Methods("GET")

	// Messages methods
	r.HandleFunc("/messages/send", HandleSendMessage).Methods("POST")
	r.HandleFunc("/messages/media", HandleSendMedia).Methods("POST")

	// Contacts methods (avatar + resolução LID→número real)
	r.HandleFunc("/contacts/avatar", HandleContactAvatar).Methods("GET")
	r.HandleFunc("/contacts/resolve-lid", HandleResolveLid).Methods("GET")
	r.HandleFunc("/contacts/check", HandleCheckNumbers).Methods("POST")

	// Interactive messages (PoC: buttons / list / carousel)
	r.HandleFunc("/messages/buttons", HandleSendButtons).Methods("POST")
	r.HandleFunc("/messages/list", HandleSendList).Methods("POST")
	r.HandleFunc("/messages/carousel", HandleSendCarousel).Methods("POST")

	// Groups methods
	r.HandleFunc("/groups", HandleGetGroups).Methods("GET")
	r.HandleFunc("/groups/{id}", HandleGetGroupInfo).Methods("GET")
	r.HandleFunc("/groups/{id}/members", HandleGetGroupMembers).Methods("GET")
	r.HandleFunc("/groups/send", HandleSendGroupMessage).Methods("POST")
	r.HandleFunc("/groups/promote", HandlePromoteMember).Methods("POST")
	r.HandleFunc("/groups/remove", HandleRemoveMember).Methods("POST")
	r.HandleFunc("/groups/invite", HandleGroupInvite).Methods("GET")

	// Paridade com o WhatsMeowProvider do backend (Fase 1b)
	r.HandleFunc("/groups/media", HandleSendGroupMedia).Methods("POST")
	r.HandleFunc("/groups/add", HandleAddMember).Methods("POST")
	r.HandleFunc("/groups/demote", HandleDemoteMember).Methods("POST")
	r.HandleFunc("/groups/create", HandleCreateGroup).Methods("POST")
	r.HandleFunc("/groups/join", HandleGroupLifecycle).Methods("POST")
	r.HandleFunc("/groups/leave", HandleGroupLifecycle).Methods("POST")
	r.HandleFunc("/groups/announcement", HandleGroupAnnouncement).Methods("POST")
	r.HandleFunc("/groups/subject", HandleGroupSubject).Methods("POST")
	r.HandleFunc("/groups/description", HandleGroupDescription).Methods("POST")
	r.HandleFunc("/groups/revoke-invite", HandleRevokeInvite).Methods("POST")
	r.HandleFunc("/groups/mention-all", HandleGroupMentionAll).Methods("POST")
	r.HandleFunc("/groups/photo", HandleSetGroupPhoto).Methods("POST")

	// Enquete nativa (usuário ou grupo)
	r.HandleFunc("/messages/poll", HandleSendPoll).Methods("POST")

	return r
}

func jsonContentTypeMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		next.ServeHTTP(w, r)
	})
}

// authMiddleware enforces a static bearer token when API_TOKEN is set.
// When API_TOKEN is empty the service is open (intended for local dev only).
// /health is always exempt.
func authMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token := os.Getenv("API_TOKEN")
		if token == "" || r.URL.Path == "/health" {
			next.ServeHTTP(w, r)
			return
		}

		provided := strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer"))
		if provided == "" {
			provided = strings.TrimSpace(r.Header.Get("X-API-Token"))
		}

		if subtle.ConstantTimeCompare([]byte(provided), []byte(token)) != 1 {
			errorResponse(w, http.StatusUnauthorized, "Unauthorized")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func HandleHealth(w http.ResponseWriter, r *http.Request) {
	clientsMu.RLock()
	sessions := len(clientsMap)
	clientsMu.RUnlock()
	jsonResponse(w, http.StatusOK, map[string]interface{}{
		"status":   "ok",
		"sessions": sessions,
	})
}

func jsonResponse(w http.ResponseWriter, status int, payload interface{}) {
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(payload)
}

func errorResponse(w http.ResponseWriter, status int, message string) {
	jsonResponse(w, status, map[string]interface{}{"success": false, "error": message})
}
