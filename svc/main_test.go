package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestInfo(t *testing.T) {
	env := map[string]string{"APP_NAME": "demo", "ADMIN_TOKEN": "s3cret-value", "HOLA_PROJECT_ID": "project-1"}
	h := newHandler(func(k string) string { return env[k] }, time.Unix(0, 0))
	for _, path := range []string{"/", "/svc", "/svc/"} {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.Header.Set("X-Request-Id", "req-1")
		h.ServeHTTP(rec, req)
		if rec.Code != 200 {
			t.Fatalf("%s: %d", path, rec.Code)
		}
		var out map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatal(err)
		}
		if out["app"] != "demo" || out["admin_token_set"] != true || out["project_id"] != "project-1" {
			t.Fatalf("%s: %v", path, out)
		}
		if out["requests"] == float64(0) {
			t.Fatalf("%s: request through Glue not counted: %v", path, out)
		}
		if strings.Contains(rec.Body.String(), "s3cret-value") {
			t.Fatal("the secret value must never be written")
		}
	}
}

func TestHealthAndNotFound(t *testing.T) {
	h := newHandler(func(string) string { return "" }, time.Now())
	for path, want := range map[string]int{"/svc/healthz": 200, "/healthz": 200, "/svc/nope": 404} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != want {
			t.Errorf("%s: %d, want %d", path, rec.Code, want)
		}
	}
}

func TestProbesAreNotCounted(t *testing.T) {
	h := newHandler(func(string) string { return "" }, time.Now())
	for i := 0; i < 3; i++ {
		h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/", nil))
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	var out map[string]any
	json.Unmarshal(rec.Body.Bytes(), &out)
	if out["requests"] != float64(0) {
		t.Fatalf("probes counted: %v", out)
	}
}
