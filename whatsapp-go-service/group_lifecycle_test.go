package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestGroupLifecycleRejectsInvalidOrDisconnectedRequests(t *testing.T) {
	for _, tc := range []struct {
		path, body string
		status     int
	}{
		{"/groups/join", "{", http.StatusBadRequest},
		{"/groups/leave", `{"session":"nonexistent-lifecycle-test","group_id":"120123@g.us"}`, http.StatusUnauthorized},
		{"/groups/join", `{"session":"nonexistent-lifecycle-test","code":"AAAAAAAAAAAAAAAAAAAAAA"}`, http.StatusUnauthorized},
	} {
		r := httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(tc.body))
		w := httptest.NewRecorder()
		HandleGroupLifecycle(w, r)
		if w.Code != tc.status {
			t.Fatalf("%s: got %d, want %d", tc.path, w.Code, tc.status)
		}
	}
}

func TestGroupAnnouncementRejectsInvalidOrDisconnectedRequests(t *testing.T) {
	for _, tc := range []struct {
		body   string
		status int
	}{
		{"{", http.StatusBadRequest},
		{`{"session":"missing","group_id":"evil","enabled":true}`, http.StatusBadRequest},
		{`{"session":"missing","group_id":"120123@g.us","enabled":true}`, http.StatusUnauthorized},
	} {
		w := httptest.NewRecorder()
		HandleGroupAnnouncement(w, httptest.NewRequest(http.MethodPost, "/groups/announcement", strings.NewReader(tc.body)))
		if w.Code != tc.status {
			t.Fatalf("got %d, want %d", w.Code, tc.status)
		}
	}
}
