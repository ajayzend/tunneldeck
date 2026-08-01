package domain

// FailureClass classifies why a tunnel attempt ended, so the supervisor can
// decide whether to retry and how to present the failure to the user.
type FailureClass string

const (
	FailureTransient      FailureClass = "transient"
	FailureAuthentication FailureClass = "authentication"
	FailureConfiguration  FailureClass = "configuration"
	FailureDependency     FailureClass = "dependency"
	FailureConflict       FailureClass = "conflict"
	FailurePermission     FailureClass = "permission"
	FailureCancellation   FailureClass = "cancellation"
	FailureUnknown        FailureClass = "unknown"
)

// Retryable reports whether the supervisor should schedule a reconnect for
// this failure class. Configuration, dependency, permission, and
// cancellation failures require user or environment action, not a retry.
func (c FailureClass) Retryable() bool {
	switch c {
	case FailureTransient, FailureAuthentication:
		return true
	default:
		return false
	}
}
