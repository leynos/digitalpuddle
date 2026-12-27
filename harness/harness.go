// Package harness controls a run-local DigitalPuddle stack from Go tests.
package harness

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"time"
)

// Run identifies one Compose project and its two loopback ports.
type Run struct {
	Name         string
	Port, S3Port uint16
}

func (r Run) compose(ctx context.Context, args ...string) error {
	if !regexp.MustCompile("^[a-z][a-z0-9-]{1,22}$").MatchString(r.Name) || r.Port == 0 || r.S3Port == 0 || r.Port == r.S3Port {
		return fmt.Errorf("invalid run settings")
	}
	cmd := exec.CommandContext(ctx, "docker", append([]string{"compose", "-p", r.Name}, args...)...)
	cmd.Env = append(os.Environ(), "COMPOSE_PROJECT_NAME="+r.Name, fmt.Sprintf("DP_PORT=%d", r.Port), fmt.Sprintf("DP_S3_PORT=%d", r.S3Port))
	cmd.Stdout = os.Stderr
	cmd.Stderr = os.Stderr
	return cmd.Run()
}

// Up starts the project from the repository root.
func (r Run) Up(ctx context.Context) error { return r.compose(ctx, "up", "-d", "--wait") }

// Down removes the project and its private MinIO volume.
func (r Run) Down(ctx context.Context) error { return r.compose(ctx, "down", "--volumes") }

// Endpoint is the DigitalOcean provider api_endpoint.
func (r Run) Endpoint() string { return fmt.Sprintf("http://127.0.0.1:%d", r.Port) }

// S3Endpoint is the private object store.
func (r Run) S3Endpoint() string { return fmt.Sprintf("http://127.0.0.1:%d", r.S3Port) }
func (r Run) call(ctx context.Context, path string, body []byte) ([]byte, error) {
	method := http.MethodGet
	if body != nil {
		method = http.MethodPost
	}
	req, err := http.NewRequestWithContext(ctx, method, r.Endpoint()+path, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("%s returned %d", path, res.StatusCode)
	}
	return io.ReadAll(res.Body)
}

const admin = "/_digitalpuddle/"

// Ready waits for health until the caller's deadline.
func (r Run) Ready(ctx context.Context) error {
	for {
		if _, err := r.call(ctx, admin+"health", nil); err == nil {
			return nil
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(100 * time.Millisecond):
		}
	}
}

// Scenario validates and installs a JSON scenario.
func (r Run) Scenario(ctx context.Context, data []byte) error {
	if !json.Valid(data) {
		return fmt.Errorf("invalid scenario JSON")
	}
	_, err := r.call(ctx, admin+"scenario", data)
	return err
}

// Tick advances virtual time by the given milliseconds.
func (r Run) Tick(ctx context.Context, ms uint64) error {
	_, err := r.call(ctx, admin+"clock/tick", []byte(`{"ms":`+strconv.FormatUint(ms, 10)+"}"))
	return err
}

// Drain processes all scheduled effects.
func (r Run) Drain(ctx context.Context) error {
	_, err := r.call(ctx, admin+"clock/run-until-idle", []byte{})
	return err
}

// Kubeconfig returns sensitive bytes for a private Kubernetes client.
func (r Run) Kubeconfig(ctx context.Context, id string) ([]byte, error) {
	if !regexp.MustCompile("^[0-9a-f-]{36}$").MatchString(id) {
		return nil, fmt.Errorf("invalid cluster ID")
	}
	return r.call(ctx, "/v2/kubernetes/clusters/"+id+"/kubeconfig", nil)
}

// AssertJournal compares the entire ordered response.
func (r Run) AssertJournal(ctx context.Context, want []byte) error {
	got, err := r.call(ctx, admin+"journal", nil)
	if err != nil {
		return err
	}
	if !bytes.Equal(got, want) {
		return fmt.Errorf("journal differs")
	}
	return nil
}

// AssertClean rejects active, orphaned and malformed results.
func (r Run) AssertClean(ctx context.Context) error {
	data, err := r.call(ctx, admin+"resources/leaks", nil)
	if err != nil {
		return err
	}
	var report struct{ Clean bool }
	if err = json.Unmarshal(data, &report); err != nil {
		return err
	}
	if !report.Clean {
		return fmt.Errorf("resources remain")
	}
	return nil
}
