// svc: the container of hola-starter, a tiny Go HTTP service deployed to Run.
//
// Glue routes <host>/svc/... to it (containers: path: /svc in hola.yaml).
//
//	GET /svc/         what the container got from the platform (JSON)
//	GET /svc/healthz  "ok"
//
// Everything comes from environment variables: the project config
// (APP_NAME, WELCOME, MAX_MESSAGES), the project secret ADMIN_TOKEN, the
// container env (LOG_PREFIX), and the variables Run sets (PORT,
// HOLA_PROJECT_ID, HOLA_DEPLOYMENT_ID...). Its output goes to the project
// logs: hola logs --source run.
package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"strings"
	"sync/atomic"
	"time"
)

func main() {
	log.SetFlags(0)
	log.SetOutput(os.Stdout) // stdout: level info in the project logs (stderr is error)
	log.SetPrefix(os.Getenv("LOG_PREFIX"))
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	h := newHandler(os.Getenv, time.Now())
	log.Printf("listening on :%s (project %s)", port, os.Getenv("HOLA_PROJECT_ID"))
	log.Fatal(http.ListenAndServe(":"+port, h))
}

// newHandler serves the API; getenv is os.Getenv (tests pass their own).
func newHandler(getenv func(string) string, started time.Time) http.Handler {
	var requests atomic.Int64
	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		// Run probes GET / directly while the container starts: only the
		// requests that came through Glue (they carry X-Request-Id) count
		n := requests.Load()
		if id := r.Header.Get("X-Request-Id"); id != "" {
			n = requests.Add(1)
			log.Printf("%s %s request %s (%d served)", r.Method, r.URL.Path, id, n)
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(map[string]any{
			"service":         "svc",
			"app":             getenv("APP_NAME"),
			"welcome":         getenv("WELCOME"),
			"admin_token_set": getenv("ADMIN_TOKEN") != "", // never the value
			"project_id":      getenv("HOLA_PROJECT_ID"),
			"deployment_id":   getenv("HOLA_DEPLOYMENT_ID"),
			"started_at":      started.UTC().Format(time.RFC3339),
			"requests":        n,
		})
	})
	// Glue may forward the path with or without the /svc prefix: accept both.
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if p := strings.TrimPrefix(r.URL.Path, "/svc"); p != r.URL.Path {
			if p == "" {
				p = "/"
			}
			r.URL.Path = p
		}
		mux.ServeHTTP(w, r)
	})
}
