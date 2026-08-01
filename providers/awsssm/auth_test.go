package awsssm

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/clock/clocktest"
	"tunneldeck/internal/platform/process"
	"tunneldeck/internal/platform/process/processtest"
)

type eventBox struct {
	mu     sync.Mutex
	events []domain.Event
}

func (b *eventBox) emit(e domain.Event) {
	b.mu.Lock()
	b.events = append(b.events, e)
	b.mu.Unlock()
}

func (b *eventBox) all() []domain.Event {
	b.mu.Lock()
	defer b.mu.Unlock()
	out := make([]domain.Event, len(b.events))
	copy(out, b.events)
	return out
}

func waitForCond(t *testing.T, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("timed out waiting for condition")
}

func TestIdaptiveAuth_MissingIdpURL_FailsWithoutLaunchingAnything(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	runner := &processtest.Runner{}
	auth := NewIdaptiveAuth(IdaptiveAuthConfig{}, runner, fc)
	var events eventBox

	err := auth.EnsureLogin(context.Background(), "profile-a", "tunnel-1", events.emit)
	if err == nil {
		t.Fatal("expected an error when idpUrl is not configured")
	}
	var de *domain.Error
	if !errors.As(err, &de) || de.Class != domain.FailureConfiguration {
		t.Fatalf("expected FailureConfiguration, got %v", err)
	}
	if got := runner.StartCount(); got != 0 {
		t.Fatalf("expected no process launched, got %d", got)
	}
}

func TestIdaptiveAuth_WarmsBrowserThenLogsIn_ScrapesURLAndCode(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	runner := &processtest.Runner{}

	loginProc := processtest.NewProcess()
	runner.Behaviors = []func(process.Spec) *processtest.Process{
		func(spec process.Spec) *processtest.Process { // browser warm-up launch
			if spec.Path != "my-browser" {
				t.Errorf("expected browser command %q, got %q", "my-browser", spec.Path)
			}
			if len(spec.Args) != 1 || spec.Args[0] != "https://idaptive.example/app" {
				t.Errorf("expected browser args [idpUrl], got %v", spec.Args)
			}
			return processtest.NewProcess()
		},
		func(spec process.Spec) *processtest.Process { // aws sso login
			if spec.Path != "aws" || len(spec.Args) < 2 || spec.Args[0] != "sso" || spec.Args[1] != "login" {
				t.Errorf("expected `aws sso login ...`, got %v", spec.Args)
			}
			return loginProc
		},
	}

	cfg := IdaptiveAuthConfig{IdpURL: "https://idaptive.example/app", Browser: "my-browser", WarmSeconds: 5 * time.Second}
	auth := NewIdaptiveAuth(cfg, runner, fc)
	var events eventBox

	done := make(chan error, 1)
	go func() { done <- auth.EnsureLogin(context.Background(), "profile-a", "tunnel-1", events.emit) }()

	// Let EnsureLogin reach the warm-seconds wait, then advance past it.
	waitForCond(t, func() bool { return runner.StartCount() >= 1 })
	time.Sleep(15 * time.Millisecond)
	fc.Advance(cfg.WarmSeconds)

	waitForCond(t, func() bool { return runner.StartCount() >= 2 })

	// URL and code arrive on separate lines, as the real AWS CLI does.
	loginProc.Emit("Attempting to open the SSO authorization page in your default browser.")
	loginProc.Emit("If the browser does not open, visit the following URL:")
	loginProc.Emit("https://device.sso.us-east-1.amazonaws.com/")
	loginProc.Emit("and enter the code:")
	loginProc.Emit("ABCD-1234")
	loginProc.Exit(0, nil)

	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("EnsureLogin: %v", err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for EnsureLogin to return")
	}

	var promptMsgs []string
	sawResult := false
	for _, e := range events.all() {
		if e.Kind == domain.EventAuthPrompt {
			promptMsgs = append(promptMsgs, e.Message)
		}
		if e.Kind == domain.EventAuthResult {
			sawResult = true
		}
	}
	if !sawResult {
		t.Fatalf("expected an EventAuthResult on success")
	}
	last := promptMsgs[len(promptMsgs)-1]
	if !strings.Contains(last, "https://device.sso.us-east-1.amazonaws.com/") || !strings.Contains(last, "ABCD-1234") {
		t.Fatalf("expected final prompt to correlate URL and code across lines, got %q", last)
	}
}

func TestIdaptiveAuth_DedupesConcurrentLoginsForSameProfile(t *testing.T) {
	fc := clocktest.New(time.Unix(0, 0))
	runner := &processtest.Runner{}

	loginProc := processtest.NewProcess()
	runner.Behaviors = []func(process.Spec) *processtest.Process{
		func(process.Spec) *processtest.Process { return processtest.NewProcess() }, // browser
		func(process.Spec) *processtest.Process { return loginProc },                // aws sso login
	}

	cfg := IdaptiveAuthConfig{IdpURL: "https://idaptive.example/app", Browser: "my-browser", WarmSeconds: 1 * time.Millisecond}
	auth := NewIdaptiveAuth(cfg, runner, fc)
	var events eventBox

	results := make(chan error, 2)
	go func() { results <- auth.EnsureLogin(context.Background(), "shared-profile", "tunnel-1", events.emit) }()
	go func() { results <- auth.EnsureLogin(context.Background(), "shared-profile", "tunnel-2", events.emit) }()

	waitForCond(t, func() bool { return runner.StartCount() >= 1 })
	time.Sleep(15 * time.Millisecond)
	fc.Advance(cfg.WarmSeconds)
	waitForCond(t, func() bool { return runner.StartCount() >= 2 })

	loginProc.Exit(0, nil)

	for i := 0; i < 2; i++ {
		select {
		case err := <-results:
			if err != nil {
				t.Fatalf("EnsureLogin: %v", err)
			}
		case <-time.After(2 * time.Second):
			t.Fatal("timed out waiting for both EnsureLogin calls")
		}
	}

	// Give any (incorrect) extra login attempt a moment to show up.
	time.Sleep(30 * time.Millisecond)
	if got := runner.StartCount(); got != 2 {
		t.Fatalf("expected exactly one browser launch + one login for two tunnels sharing a profile, got %d process starts", got)
	}
}
