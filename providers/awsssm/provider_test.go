package awsssm

import (
	"context"
	"errors"
	"testing"

	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/process"
	"tunneldeck/internal/platform/process/processtest"
)

func validSpec() domain.TunnelSpec {
	return domain.TunnelSpec{
		ID:             "t1",
		Remote:         domain.Endpoint{Host: "db.internal", Port: 5432},
		Local:          domain.Endpoint{Host: "127.0.0.1", Port: 15432},
		AuthProfileRef: "profile-a",
		ProviderConfig: Config{Profile: "profile-a", Region: "us-east-1", Target: "mi-0123456789abcdef0"},
	}
}

func TestProvider_Validate_RejectsMissingFields(t *testing.T) {
	base := validSpec()

	cases := []struct {
		name   string
		modify func(*domain.TunnelSpec)
	}{
		{"missing profile", func(s *domain.TunnelSpec) { s.ProviderConfig = Config{Region: "us-east-1", Target: "mi-x"} }},
		{"missing region", func(s *domain.TunnelSpec) { s.ProviderConfig = Config{Profile: "p", Target: "mi-x"} }},
		{"missing target", func(s *domain.TunnelSpec) { s.ProviderConfig = Config{Profile: "p", Region: "us-east-1"} }},
		{"missing remote host", func(s *domain.TunnelSpec) { s.Remote.Host = "" }},
		{"invalid remote port", func(s *domain.TunnelSpec) { s.Remote.Port = 0 }},
		{"invalid local port", func(s *domain.TunnelSpec) { s.Local.Port = 70000 }},
		{"missing auth profile ref", func(s *domain.TunnelSpec) { s.AuthProfileRef = "" }},
	}

	p := NewProvider(&processtest.Runner{}, &stubAuth{}, func(domain.Event) {})
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			spec := base
			tc.modify(&spec)
			if err := p.Validate(&spec); err == nil {
				t.Fatalf("expected an error for %s", tc.name)
			}
		})
	}
}

func TestProvider_Validate_AcceptsWellFormedSpec(t *testing.T) {
	p := NewProvider(&processtest.Runner{}, &stubAuth{}, func(domain.Event) {})
	spec := validSpec()
	if err := p.Validate(&spec); err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
}

func TestProvider_Start_BuildsExpectedArgv(t *testing.T) {
	runner := &processtest.Runner{}
	p := NewProvider(runner, &stubAuth{}, func(domain.Event) {})
	spec := validSpec()

	sess, err := p.Start(context.Background(), &spec)
	if err != nil {
		t.Fatalf("Start: %v", err)
	}
	defer func() { _ = sess.Stop(context.Background()) }()

	starts := runner.StartsSnapshot()
	if len(starts) != 1 {
		t.Fatalf("expected exactly one process launch, got %d", len(starts))
	}
	got := starts[0]
	if got.Path != "aws" {
		t.Fatalf("expected path %q, got %q", "aws", got.Path)
	}
	want := []string{
		"ssm", "start-session",
		"--profile", "profile-a",
		"--region", "us-east-1",
		"--target", "mi-0123456789abcdef0",
		"--document-name", "AWS-StartPortForwardingSessionToRemoteHost",
		"--parameters", "host=db.internal,portNumber=5432,localPortNumber=15432",
	}
	if len(got.Args) != len(want) {
		t.Fatalf("argv length mismatch: got %v, want %v", got.Args, want)
	}
	for i := range want {
		if got.Args[i] != want[i] {
			t.Fatalf("argv[%d]: got %q, want %q (full argv %v)", i, got.Args[i], want[i], got.Args)
		}
	}
}

func TestProvider_Start_PropagatesRunnerFailureAsDependency(t *testing.T) {
	p := NewProvider(failingRunner{}, &stubAuth{}, func(domain.Event) {})
	spec := validSpec()

	_, err := p.Start(context.Background(), &spec)
	if err == nil {
		t.Fatalf("expected an error")
	}
	var de *domain.Error
	if !errors.As(err, &de) || de.Class != domain.FailureDependency {
		t.Fatalf("expected FailureDependency, got %v", err)
	}
}

type failingRunner struct{}

func (failingRunner) Start(process.Spec) (process.Process, error) {
	return nil, errors.New("executable not found")
}

type stubAuth struct{}

func (stubAuth) CheckAuth(ctx context.Context, profile string) error { return nil }
func (stubAuth) EnsureLogin(ctx context.Context, profile, tunnelID string, emit func(domain.Event)) error {
	return nil
}
