// Package processtest provides a fake process.Runner for deterministic
// supervisor and provider tests, so no real binary is ever spawned in CI.
package processtest

import (
	"context"
	"sync"
	"sync/atomic"
	"time"

	"tunneldeck/internal/platform/process"
)

var nextPid int64 = 10000

// Runner is a fake process.Runner. Tests queue Behaviors (one per expected
// Start call) or set Default for any call without a queued behavior, then
// drive the returned *Process objects directly via Emit/Exit.
type Runner struct {
	mu        sync.Mutex
	Behaviors []func(spec process.Spec) *Process
	Default   func(spec process.Spec) *Process
	Starts    []process.Spec
}

func (r *Runner) Start(spec process.Spec) (process.Process, error) {
	r.mu.Lock()
	r.Starts = append(r.Starts, spec)
	var b func(spec process.Spec) *Process
	if len(r.Behaviors) > 0 {
		b = r.Behaviors[0]
		r.Behaviors = r.Behaviors[1:]
	} else {
		b = r.Default
	}
	r.mu.Unlock()

	if b == nil {
		b = func(process.Spec) *Process { return NewProcess() }
	}
	return b(spec), nil
}

// StartCount safely reads how many Start calls have been made so far.
func (r *Runner) StartCount() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.Starts)
}

// StartsSnapshot safely copies the specs passed to Start so far.
func (r *Runner) StartsSnapshot() []process.Spec {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make([]process.Spec, len(r.Starts))
	copy(out, r.Starts)
	return out
}

// Process is a fake process.Process a test drives by hand.
type Process struct {
	pid      int
	lines    chan string
	done     chan process.Result
	exited   atomic.Bool
	stopped  atomic.Bool
	StopFunc func(ctx context.Context, grace time.Duration) error
}

func NewProcess() *Process {
	pid := int(atomic.AddInt64(&nextPid, 1))
	return &Process{
		pid:   pid,
		lines: make(chan string, 500),
		done:  make(chan process.Result, 1),
	}
}

func (p *Process) Pid() int                    { return p.pid }
func (p *Process) Lines() <-chan string        { return p.lines }
func (p *Process) Done() <-chan process.Result { return p.done }
func (p *Process) Stopped() bool               { return p.stopped.Load() }

// Emit delivers one output line, as if the process had printed it.
func (p *Process) Emit(line string) {
	if p.exited.Load() {
		return
	}
	select {
	case p.lines <- line:
	default:
	}
}

// Exit ends the fake process exactly once with the given outcome.
func (p *Process) Exit(code int, err error) {
	if !p.exited.CompareAndSwap(false, true) {
		return
	}
	close(p.lines)
	p.done <- process.Result{ExitCode: code, Err: err}
	close(p.done)
}

func (p *Process) Stop(ctx context.Context, grace time.Duration) error {
	p.stopped.Store(true)
	if p.StopFunc != nil {
		return p.StopFunc(ctx, grace)
	}
	p.Exit(0, nil)
	return nil
}
