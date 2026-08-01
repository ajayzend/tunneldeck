package awsssm

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/process/processtest"
)

func TestSession_ReadyPatternMarksReady(t *testing.T) {
	proc := processtest.NewProcess()
	sess := newSession(proc)

	proc.Emit("Starting session with SessionId: abc-123")
	proc.Emit("Port 15432 opened for sessionId abc-123.")
	proc.Emit("Waiting for connections...")

	select {
	case <-sess.Ready():
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for Ready()")
	}

	proc.Exit(0, nil)
	res := <-sess.Done()
	if res.Class != domain.FailureTransient {
		t.Fatalf("expected FailureTransient for a clean exit, got %s", res.Class)
	}
}

func TestSession_NeverMarksReadyWithoutPatternMatch(t *testing.T) {
	proc := processtest.NewProcess()
	sess := newSession(proc)

	proc.Emit("some unrelated diagnostic output")

	select {
	case <-sess.Ready():
		t.Fatal("Ready() must not fire without a matching pattern or the supervisor's own grace fallback")
	case <-time.After(50 * time.Millisecond):
	}
	proc.Exit(0, nil)
	<-sess.Done()
}

func TestSession_ClassifiesAuthErrors(t *testing.T) {
	proc := processtest.NewProcess()
	sess := newSession(proc)

	proc.Emit("An error occurred (ExpiredTokenException) when calling the StartSession operation")
	proc.Exit(1, errors.New("exit status 1"))

	res := <-sess.Done()
	if res.Class != domain.FailureAuthentication {
		t.Fatalf("expected FailureAuthentication, got %s", res.Class)
	}
	if !strings.Contains(res.Message, "ExpiredTokenException") {
		t.Fatalf("expected message to carry the classified line, got %q", res.Message)
	}
}

func TestSession_ClassifiesGenericErrorsAsTransient(t *testing.T) {
	proc := processtest.NewProcess()
	sess := newSession(proc)

	proc.Emit("TargetNotConnected: abc-123 is not connected, failed to start session")
	proc.Exit(255, errors.New("exit status 255"))

	res := <-sess.Done()
	if res.Class != domain.FailureTransient {
		t.Fatalf("expected FailureTransient, got %s", res.Class)
	}
	if !strings.Contains(res.Message, "TargetNotConnected") {
		t.Fatalf("expected message to carry the last error line, got %q", res.Message)
	}
}

func TestSession_StopDelegatesToProcess(t *testing.T) {
	proc := processtest.NewProcess()
	sess := newSession(proc)

	if err := sess.Stop(context.Background()); err != nil {
		t.Fatalf("Stop: %v", err)
	}
	if !proc.Stopped() {
		t.Fatalf("expected Session.Stop to delegate to the underlying process")
	}
	<-sess.Done()
}
