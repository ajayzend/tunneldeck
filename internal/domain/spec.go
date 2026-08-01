package domain

import "time"

// Endpoint is a host/port pair. LocalEndpoint.Host is expected to be a
// loopback address unless a caller has explicitly confirmed a public bind.
type Endpoint struct {
	Host string
	Port int
}

// ReconnectPolicy controls the supervisor's retry backoff and readiness
// grace period for a tunnel. Zero values mean "use the supervisor default".
type ReconnectPolicy struct {
	BaseDelay        time.Duration
	MaxDelay         time.Duration
	StableResetAfter time.Duration
	ReadyGrace       time.Duration
}

// ProviderConfig is normalized, provider-specific configuration. Concrete
// providers define their own type implementing this interface; the domain
// and supervisor packages only ever see the interface, never untyped maps.
type ProviderConfig interface {
	ProviderName() string
}

// TunnelSpec is the provider-neutral description of one supervised tunnel.
type TunnelSpec struct {
	ID             string
	DisplayName    string
	Environment    string
	Tags           []string
	Local          Endpoint
	Remote         Endpoint
	ProviderName   string
	ProviderConfig ProviderConfig
	AuthProfileRef string
	Reconnect      ReconnectPolicy
}
