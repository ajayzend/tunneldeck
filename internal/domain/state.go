// Package domain defines TunnelDeck's provider-neutral tunnel lifecycle types.
// Nothing here may import Wails, React concepts, AWS SDK types, or concrete providers.
package domain

// TunnelState is the lifecycle state of a supervised tunnel.
type TunnelState string

const (
	StateStopped        TunnelState = "stopped"
	StateStarting       TunnelState = "starting"
	StateAuthenticating TunnelState = "authenticating"
	StateConnected      TunnelState = "connected"
	StateReconnecting   TunnelState = "reconnecting"
	StateStopping       TunnelState = "stopping"
	StateFailed         TunnelState = "failed"
)
