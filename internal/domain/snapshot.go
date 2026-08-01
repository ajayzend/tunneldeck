package domain

import "time"

// Snapshot is the authoritative, point-in-time view of one supervised
// tunnel, as owned by the supervisor. UI and CLI clients render this; they
// never derive lifecycle state themselves.
type Snapshot struct {
	Spec      TunnelSpec
	State     TunnelState
	DesiredOn bool
	Restarts  int
	UpSince   *time.Time
	LastError string
}
