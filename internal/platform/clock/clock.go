// Package clock abstracts time so the supervisor's backoff, stable-reset,
// and readiness-grace timers can be driven deterministically in tests.
package clock

import "time"

// Clock is the minimal time source the supervisor depends on.
type Clock interface {
	Now() time.Time
	After(d time.Duration) <-chan time.Time
}

// Real is the production Clock, backed by the standard library.
type Real struct{}

func (Real) Now() time.Time                         { return time.Now() }
func (Real) After(d time.Duration) <-chan time.Time { return time.After(d) }
