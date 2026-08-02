//go:build windows

package process

import (
	"bufio"
	"context"
	"io"
	"os/exec"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const lineBufferSize = 500

type Spec struct {
	Path string
	Args []string
	Env  []string
}

type Result struct {
	ExitCode int
	Err      error
}

type Process interface {
	Pid() int
	Lines() <-chan string
	Done() <-chan Result
	Stop(ctx context.Context, grace time.Duration) error
}

type Runner interface {
	Start(spec Spec) (Process, error)
}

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
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: syscall.CREATE_NEW_PROCESS_GROUP}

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

	job, err := createKillOnCloseJob()
	if err != nil {
		_ = cmd.Process.Kill()
		_, _ = cmd.Process.Wait()
		return nil, err
	}
	processHandle, err := windows.OpenProcess(windows.PROCESS_TERMINATE|windows.PROCESS_SET_QUOTA|windows.PROCESS_QUERY_LIMITED_INFORMATION, false, uint32(cmd.Process.Pid))
	if err != nil {
		_ = windows.CloseHandle(job)
		_ = cmd.Process.Kill()
		_, _ = cmd.Process.Wait()
		return nil, err
	}
	if err := windows.AssignProcessToJobObject(job, processHandle); err != nil {
		_ = windows.CloseHandle(processHandle)
		_ = windows.CloseHandle(job)
		_ = cmd.Process.Kill()
		_, _ = cmd.Process.Wait()
		return nil, err
	}
	_ = windows.CloseHandle(processHandle)

	p := &execProcess{
		cmd:    cmd,
		job:    job,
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
		err := cmd.Wait()
		code := 0
		if cmd.ProcessState != nil {
			code = cmd.ProcessState.ExitCode()
		}
		close(p.exited)
		p.done <- Result{ExitCode: code, Err: err}
		close(p.done)
		_ = windows.CloseHandle(job)
	}()

	return p, nil
}

type execProcess struct {
	cmd      *exec.Cmd
	job      windows.Handle
	lines    chan string
	done     chan Result
	exited   chan struct{}
	stopOnce sync.Once
}

func (p *execProcess) Pid() int             { return p.cmd.Process.Pid }
func (p *execProcess) Lines() <-chan string { return p.lines }
func (p *execProcess) Done() <-chan Result  { return p.done }

func (p *execProcess) pump(r io.Reader, wg *sync.WaitGroup) {
	defer wg.Done()
	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for scanner.Scan() {
		select {
		case p.lines <- scanner.Text():
		default:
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
	select {
	case <-p.exited:
		return nil
	default:
	}

	_ = windows.TerminateJobObject(p.job, 1)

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

	_ = p.cmd.Process.Kill()
	<-p.exited
	return nil
}

func createKillOnCloseJob() (windows.Handle, error) {
	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return 0, err
	}

	info := windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{}
	info.BasicLimitInformation.LimitFlags = windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	infoPtr := uintptr(unsafe.Pointer(&info))
	if _, err := windows.SetInformationJobObject(
		job,
		windows.JobObjectExtendedLimitInformation,
		uintptr(infoPtr),
		uint32(unsafe.Sizeof(info)),
	); err != nil {
		_ = windows.CloseHandle(job)
		return 0, err
	}

	return job, nil
}
