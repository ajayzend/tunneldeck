// Package diag checks whether TunnelDeck's external dependencies are on
// PATH, so the UI can surface a clear "install X" message instead of a
// confusing spawn failure the first time a tunnel is started.
package diag

import "os/exec"

// Check is the result of looking for one required binary.
type Check struct {
	Name  string
	Path  string // resolved absolute path, if Found
	Found bool
	Error string // human-readable reason, if not Found
}

// Report is the full dependency-diagnostics result.
type Report struct {
	Checks []Check
}

// Run checks every binary TunnelDeck's AWS SSM provider depends on.
func Run() Report {
	return Report{Checks: []Check{
		checkBinary("aws"),
		checkBinary("session-manager-plugin"),
	}}
}

func checkBinary(name string) Check {
	path, err := exec.LookPath(name)
	if err != nil {
		return Check{Name: name, Error: err.Error()}
	}
	return Check{Name: name, Path: path, Found: true}
}
