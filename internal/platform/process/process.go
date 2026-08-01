//go:build !windows

// Package process runs external binaries as argument arrays (never shell
// strings), captures their output through bounded readers, and terminates
// them gracefully-then-forcefully as a whole process group. Windows needs
// its own implementation (job objects instead of process groups) before
// TunnelDeck can target it; this file is Unix-only for now.
package process

import (
	"bufio"
	"context"
	"io"
	"os/exec"
	"sync"
	"syscall"
	"time"
)

// lineBufferSize bounds how many unconsumed output lines are buffered per
// process before new lines are dropped. A slow or absent reader must never
// block (and so hang) the child process.
const lineBufferSize = 500

// Spec describes one process to launch. Args are passed directly to the
// binary — never assembled into a shell command string.
type Spec struct {
	Path string
	Args []string
	// Env, if non-nil, replaces the inherited environment entirely.
	Env []string
}

// Result is the outcome of a finished process.
type Result struct {
	ExitCode int
	Err      error
}

// Process is one running (or just-finished) external process.
type Process interface {
	Pid() int
	// Lines delivers combined stdout/stderr, one line at a time, until the
	// process exits (the channel is then closed).
	Lines() <-chan string
	// Done fires exactly once with the process's outcome.
	Done() <-chan Result
	// Stop is idempotent: SIGTERM the process group, wait up to grace, then
	// SIGKILL if it hasn't exited. Safe to call after Done has fired.
	Stop(ctx context.Context, grace time.Duration) error
}

// Runner starts processes. Tests inject a fake Runner instead of spawning
// real binaries.
type Runner interface {
	Start(spec Spec) (Process, error)
}

// ExecRunner starts real OS processes, each in its own process group so
// Stop can terminate the whole tree — the binary plus any children it
// spawns (e.g. session-manager-plugin under `aws ssm start-session`).
type ExecRunner struct{}

func (ExecRunner) Start(spec Spec) (Process, error) {
	path, err := exec.LookPath(spec.Path)
	if err != nil {
		return nil, err
	}
	cmd := exec.Command(path, spec.Args...)
	if spec.Env != nil {
		cmd.Env = spec.Env
	}
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}

	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}

	p := &execProcess{
		cmd:    cmd,
		lines:  make(chan string, lineBufferSize),
		done:   make(chan Result, 1),
		exited: make(chan struct{}),
	}

	var wg sync.WaitGroup
	wg.Add(2)
	go p.pump(stdout, &wg)
	go p.pump(stderr, &wg)

	go func() {
		wg.Wait()
		close(p.lines)
		// cmd.Wait must be called exactly once, after both pipes have been
		// fully drained (standard os/exec contract).
		err := cmd.Wait()
		code := 0
		if cmd.ProcessState != nil {
			code = cmd.ProcessState.ExitCode()
		}
		close(p.exited)
		p.done <- Result{ExitCode: code, Err: err}
		close(p.done)
	}()

	return p, nil
}

type execProcess struct {
	cmd      *exec.Cmd
	lines    chan string
	done     chan Result
	exited   chan struct{} // closed when the process has exited, before done is sent
	stopOnce sync.Once
}

func (p *execProcess) Pid() int { return p.cmd.Process.Pid }

func (p *execProcess) Lines() <-chan string { return p.lines }

func (p *execProcess) Done() <-chan Result { return p.done }

func (p *execProcess) pump(r io.Reader, wg *sync.WaitGroup) {
	defer wg.Done()
	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for scanner.Scan() {
		select {
		case p.lines <- scanner.Text():
		default:
			// Bounded: drop rather than block the child process.
		}
	}
}

func (p *execProcess) Stop(ctx context.Context, grace time.Duration) error {
	var stopErr error
	p.stopOnce.Do(func() {
		stopErr = p.terminate(ctx, grace)
	})
	return stopErr
}

func (p *execProcess) terminate(ctx context.Context, grace time.Duration) error {
	pid := p.cmd.Process.Pid

	select {
	case <-p.exited:
		return nil
	default:
	}

	// Negative pid signals the whole process group (this process plus any
	// children it spawned), matching the Node implementation's
	// `process.kill(-pid, 'SIGTERM')`.
	if err := syscall.Kill(-pid, syscall.SIGTERM); err != nil {
		_ = p.cmd.Process.Signal(syscall.SIGTERM)
	}

	timer := time.NewTimer(grace)
	defer timer.Stop()
	select {
	case <-p.exited:
		return nil
	case <-timer.C:
	case <-ctx.Done():
	}

	select {
	case <-p.exited:
		return nil
	default:
	}
	if err := syscall.Kill(-pid, syscall.SIGKILL); err != nil {
		_ = p.cmd.Process.Kill()
	}
	<-p.exited
	return nil
}
