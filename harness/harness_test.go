package harness

import (
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestAssertions(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case admin + "journal":
			w.Write([]byte("[]"))
		case admin + "resources/leaks":
			w.Write([]byte(`{"clean":false}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	run := Run{Port: uint16(server.Listener.Addr().(*net.TCPAddr).Port)}
	if run.AssertClean(t.Context()) == nil || run.AssertJournal(t.Context(), []byte("[]")) != nil || run.AssertJournal(t.Context(), []byte("[1]")) == nil {
		t.Fatal("assertion mismatch")
	}
	if run.Down(t.Context()) == nil {
		t.Fatal("unnamed project accepted")
	}
}
