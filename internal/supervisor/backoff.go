package supervisor

import (
	"math/rand/v2"
	"time"

	"tunneldeck/internal/domain"
)

// Defaults mirror ssm-manager-ui's proven tunables (BACKOFF_BASE_MS,
// BACKOFF_CAP_MS, STABLE_RESET_MS, READY_GRACE_MS in the Node source), so
// day-to-day reconnect behavior is unchanged by the port.
const (
	DefaultBaseDelay        = 1 * time.Second
	DefaultMaxDelay         = 30 * time.Second
	DefaultStableResetAfter = 30 * time.Second
	DefaultReadyGrace       = 3 * time.Second

	jitterFraction = 0.2 // +/-20%
)

// Backoff computes reconnect delays: exponential, capped, with jitter, and
// resettable after a stable connected period. Jitter is a deliberate
// addition over ssm-manager-ui (per TunnelDeck's architecture rules) to
// avoid retry storms when many tunnels drop together; it does not change
// the underlying doubling progression.
type Backoff struct {
	Base  time.Duration
	Max   time.Duration
	Reset time.Duration
	// Jitter adjusts a computed delay; nil disables jitter (used in tests
	// that need exact delays).
	Jitter func(d time.Duration) time.Duration
}

func DefaultBackoff() Backoff {
	return Backoff{
		Base:   DefaultBaseDelay,
		Max:    DefaultMaxDelay,
		Reset:  DefaultStableResetAfter,
		Jitter: randomJitter,
	}
}

// BackoffFromPolicy applies any non-zero overrides from a tunnel's
// ReconnectPolicy on top of the defaults.
func BackoffFromPolicy(p domain.ReconnectPolicy) Backoff {
	b := DefaultBackoff()
	if p.BaseDelay > 0 {
		b.Base = p.BaseDelay
	}
	if p.MaxDelay > 0 {
		b.Max = p.MaxDelay
	}
	if p.StableResetAfter > 0 {
		b.Reset = p.StableResetAfter
	}
	return b
}

func randomJitter(d time.Duration) time.Duration {
	if d <= 0 {
		return d
	}
	delta := time.Duration(float64(d) * jitterFraction)
	if delta <= 0 {
		return d
	}
	// Uniform in [d-delta, d+delta].
	offset := time.Duration(rand.Int64N(int64(2*delta+1))) - delta
	out := d + offset
	if out < 0 {
		return 0
	}
	return out
}

// next returns the delay to use now (with jitter applied) and the
// un-jittered backoff value to store for the following attempt.
func (b Backoff) next(current time.Duration) (delay, nextCurrent time.Duration) {
	delay = current
	if b.Jitter != nil {
		delay = b.Jitter(delay)
	}
	nextCurrent = current * 2
	if nextCurrent > b.Max || nextCurrent <= 0 {
		nextCurrent = b.Max
	}
	return delay, nextCurrent
}
