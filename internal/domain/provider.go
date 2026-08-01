package domain

import "context"

// Provider validates configuration, checks and performs authentication, and
// starts sessions for one kind of tunnel transport (e.g. AWS SSM, SSH).
// Providers must not implement independent reconnect loops — the supervisor
// owns lifecycle, retry policy, and state for every provider.
type Provider interface {
	Name() string

	// Validate rejects a spec whose ProviderConfig is missing, malformed, or
	// inconsistent with this provider, before any process is started.
	Validate(spec *TunnelSpec) error

	// CheckAuth reports whether the spec's auth profile currently has a
	// valid session, without starting an interactive login.
	CheckAuth(ctx context.Context, spec *TunnelSpec) error

	// Authenticate performs whatever interactive or device login flow is
	// needed to establish a valid session for the spec's auth profile.
	// Implementations must dedupe concurrent calls for the same profile.
	Authenticate(ctx context.Context, spec *TunnelSpec) error

	// Start launches one connection attempt and returns immediately with a
	// Session; it does not wait for the tunnel to become ready.
	Start(ctx context.Context, spec *TunnelSpec) (Session, error)
}

// DoneResult is delivered once when a Session's underlying process ends.
type DoneResult struct {
	Class   FailureClass
	Err     error
	Message string
}

// Session is one running attempt of a provider-specific tunnel process.
// A Session is single-use: once Done fires or Stop is called, it is
// finished and the supervisor starts a new attempt via Provider.Start.
type Session interface {
	// Ready fires (closes) once the provider has positive evidence the
	// tunnel is accepting connections. The supervisor applies its own
	// grace-period fallback on top of this signal; a Session need not
	// guarantee Ready ever fires on its own.
	Ready() <-chan struct{}

	// Done fires exactly once with a classified result when the underlying
	// process exits or fails to start, for any reason including Stop.
	Done() <-chan DoneResult

	// Stop idempotently tears down the process tree. It must be safe to
	// call multiple times and safe to call after Done has already fired.
	Stop(ctx context.Context) error
}
