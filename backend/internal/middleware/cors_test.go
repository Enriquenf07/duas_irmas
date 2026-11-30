package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCORSCuringa(t *testing.T) {
	h := CORS([]string{"https://duasirmasjogos.com.br", "https://*.duas-irmas.pages.dev"})(
		http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))

	casos := map[string]bool{
		"https://duasirmasjogos.com.br":          true,
		"https://abc123.duas-irmas.pages.dev":    true,
		"https://duas-irmas.pages.dev":           false, // curinga é só para subdomínios
		"http://abc123.duas-irmas.pages.dev":     false, // esquema diferente
		"https://evil.com/.duas-irmas.pages.dev": false,
		"https://x.evilduas-irmas.pages.dev":     false,
		"https://site-malicioso.com":             false,
	}
	for origem, esperado := range casos {
		r := httptest.NewRequest("GET", "/", nil)
		r.Header.Set("Origin", origem)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if got := w.Header().Get("Access-Control-Allow-Origin") == origem; got != esperado {
			t.Errorf("%s: liberada = %v, esperado %v", origem, got, esperado)
		}
	}
}
