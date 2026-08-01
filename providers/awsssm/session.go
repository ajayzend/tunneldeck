package awsssm

import (
	"context"
	"regexp"
	"sync"
	"time"

	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/process"
)

// stopGrace bounds how long Stop waits for a graceful SIGTERM exit before
// the process package escalates to SIGKILL.
const stopGrace = 5 * time.Second

// readyPattern matches session-manager-plugin's stdout once the local
// listener is ready. authErrorPattern / genericErrorPattern classify why
// a session ended. Ported verbatim from connection.ts's READY_RE /
// AUTH_ERROR_RE so day-to-day detection behavior is unchanged.
var (
	readyPattern        = regexp.MustCompile(`(?i)Waiting for connections|opened for sessionId|Port \d+ opened`)
	authErrorPattern    = regexp.MustCompile(`(?i)ExpiredToken|credential|Unauthorized|sso|forbidden|token has expired`)
	genericErrorPattern = regexp.MustCompile(`(?i)error|fail|denied|exception`)
)

// Session wraps one `aws ssm start-session` process.
//
// CRITICAL CONSTRAINT: readiness and health must NEVER be derived from a
// TCP probe against the local forwarded port. A half-open probe forwards
// through to the remote database as an aborted connection handshake;
// enough of them trip the database's max_connect_errors and block the
// host entirely. Readiness comes only from the plugin's own stdout (see
// readyPattern) plus the supervisor's grace-period fallback timer,
// exactly as in the original ssm-manager-ui implementation — preserve
// this in any future change to session health logic.
type Session struct {
	proc process.Process

	ready     chan struct{}
	readyOnce sync.Once
	done      chan domain.DoneResult

	mu           sync.Mutex
	sawAuthError bool
	lastLine     string
}

func newSession(proc process.Process) *Session {
	s := &Session{
		proc:  proc,
		ready: make(chan struct{}),
		done:  make(chan domain.DoneResult, 1),
	}
	go s.watch()
	return s
}

func (s *Session) watch() {
	for line := range s.proc.Lines() {
		if authErrorPattern.MatchString(line) {
			s.mu.Lock()
			s.sawAuthError = true
			s.lastLine = line
			s.mu.Unlock()
		} else if genericErrorPattern.MatchString(line) {
			s.mu.Lock()
			s.lastLine = line
			s.mu.Unlock()
		}
		if readyPattern.MatchString(line) {
			s.markReady()
		}
	}

	res := <-s.proc.Done()

	s.mu.Lock()
	sawAuthError := s.sawAuthError
	lastLine := s.lastLine
	s.mu.Unlock()

	class := domain.FailureTransient
	if sawAuthError {
		class = domain.FailureAuthentication
	}
	message := lastLine
	if message == "" && res.Err != nil {
		message = res.Err.Error()
	}

	s.done <- domain.DoneResult{Class: class, Err: res.Err, Message: message}
	close(s.done)
}

func (s *Session) markReady() {
	s.readyOnce.Do(func() { close(s.ready) })
}

func (s *Session) Ready() <-chan struct{}         { return s.ready }
func (s *Session) Done() <-chan domain.DoneResult { return s.done }
func (s *Session) Stop(ctx context.Context) error { return s.proc.Stop(ctx, stopGrace) }
