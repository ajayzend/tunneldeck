package domain

import "time"

// Severity is the UI-facing importance of an Event.
type Severity string

const (
	SeverityInfo  Severity = "info"
	SeverityWarn  Severity = "warn"
	SeverityError Severity = "error"
)

// EventKind identifies what kind of thing happened, independent of Severity.
type EventKind string

const (
	EventStateChanged EventKind = "state-changed"
	EventLog          EventKind = "log"
	EventAuthPrompt   EventKind = "auth-prompt"
	EventAuthResult   EventKind = "auth-result"
)

// Event is a single structured, redacted occurrence for a tunnel. Message
// must never contain secrets (tokens, cookies, authorization codes,
// passwords) — callers are responsible for redacting before constructing
// an Event.
type Event struct {
	TunnelID     string
	Timestamp    time.Time
	Kind         EventKind
	Severity     Severity
	Message      string
	RetryAttempt int
	NextDelay    time.Duration
	Details      map[string]string
}
