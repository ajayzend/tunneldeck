package awsssm

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"sync"
	"time"

	"tunneldeck/internal/domain"
	"tunneldeck/internal/platform/clock"
	"tunneldeck/internal/platform/process"
)

// DefaultWarmSeconds mirrors ssm-manager-ui's SSO_WARM_SECONDS default.
const DefaultWarmSeconds = 7 * time.Second

// IdaptiveAuthConfig configures the Idaptive SSO warm-up fix. Nothing here
// is environment-specific in code — these values are meant to come from
// versioned config (internal/config), not be hard-coded per deployment.
type IdaptiveAuthConfig struct {
	// IdpURL is the Idaptive IdP-initiated app-click URL. Loading it first
	// authenticates and POSTs a SAML assertion into AWS, setting the
	// x-amz-sso_authn cookie, so the subsequent `aws sso login` portal
	// skips the SP-initiated redirect that otherwise 404s.
	IdpURL string
	// Browser is the command used to open IdpURL (e.g. "open" on macOS, a
	// wslview-style launcher on WSL). Empty means no browser is launched
	// automatically; the URL is emitted as an auth-prompt event instead,
	// mirroring aws-login.sh's manual fallback.
	Browser string
	// WarmSeconds is how long to wait after opening IdpURL before running
	// `aws sso login`. Defaults to DefaultWarmSeconds.
	WarmSeconds time.Duration
}

func (c IdaptiveAuthConfig) warmSeconds() time.Duration {
	if c.WarmSeconds > 0 {
		return c.WarmSeconds
	}
	return DefaultWarmSeconds
}

var (
	urlPattern  = regexp.MustCompile(`https?://[^\s)]+`)
	codePattern = regexp.MustCompile(`\b[A-Z0-9]{4}-[A-Z0-9]{4}\b`)
)

type loginResult struct {
	done chan struct{}
	err  error
}

// IdaptiveAuth is the production Authenticator: it warms an Idaptive
// IdP-initiated session before running `aws sso login`, working around the
// SP-initiated SAML 404 on WSL. This is a direct behavioral port of
// aws-login.sh + ssm-manager-ui's src/aws.ts — implemented natively here
// rather than shelling out to a sibling script.
//
// Never persist credentials, tokens, or cookies: this type relies entirely
// on the AWS CLI's own session cache (~/.aws/cli/cache, ~/.aws/sso/cache).
type IdaptiveAuth struct {
	cfg    IdaptiveAuthConfig
	runner process.Runner
	clock  clock.Clock

	mu       sync.Mutex
	inflight map[string]*loginResult
}

func NewIdaptiveAuth(cfg IdaptiveAuthConfig, runner process.Runner, clk clock.Clock) *IdaptiveAuth {
	return &IdaptiveAuth{
		cfg:      cfg,
		runner:   runner,
		clock:    clk,
		inflight: make(map[string]*loginResult),
	}
}

func (a *IdaptiveAuth) CheckAuth(ctx context.Context, profile string) error {
	proc, err := a.runner.Start(process.Spec{
		Path: "aws",
		Args: []string{"sts", "get-caller-identity", "--profile", profile},
	})
	if err != nil {
		return domain.NewError(domain.FailureAuthentication, "check-auth", err)
	}
	res := <-proc.Done()
	if res.Err != nil {
		return domain.NewError(domain.FailureAuthentication, "check-auth", fmt.Errorf("profile %q: %w", profile, res.Err))
	}
	return nil
}

// EnsureLogin deduplicates concurrent calls for the same profile — so
// toggling several tunnels that share a profile triggers at most one
// browser flow — then runs the Idaptive warm-up followed by
// `aws sso login`.
func (a *IdaptiveAuth) EnsureLogin(ctx context.Context, profile, tunnelID string, emit func(domain.Event)) error {
	a.mu.Lock()
	if lr, ok := a.inflight[profile]; ok {
		a.mu.Unlock()
		select {
		case <-lr.done:
			return lr.err
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	lr := &loginResult{done: make(chan struct{})}
	a.inflight[profile] = lr
	a.mu.Unlock()

	err := a.runLogin(ctx, profile, tunnelID, emit)

	a.mu.Lock()
	delete(a.inflight, profile)
	a.mu.Unlock()

	lr.err = err
	close(lr.done)
	return err
}

func (a *IdaptiveAuth) runLogin(ctx context.Context, profile, tunnelID string, emit func(domain.Event)) error {
	if a.cfg.IdpURL == "" {
		return domain.NewError(domain.FailureConfiguration, "auth", errors.New("awsAuth.idpUrl is not configured"))
	}

	emit(logEvent(tunnelID, domain.SeverityWarn, fmt.Sprintf("%s: session expired — signing in", profile)))

	if err := a.warmIdaptiveSession(ctx, tunnelID, emit); err != nil {
		return err
	}

	proc, err := a.runner.Start(process.Spec{Path: "aws", Args: []string{"sso", "login", "--profile", profile}})
	if err != nil {
		return domain.NewError(domain.FailureDependency, "auth", err)
	}

	// aws sso login prints the verification URL and code on separate output
	// lines, so scraping must rescan the cumulative buffer (as aws.ts does),
	// not just the latest line — otherwise a URL and a later, unrelated
	// line never get correlated into one prompt.
	var buf strings.Builder
	var lastMsg string
	for line := range proc.Lines() {
		buf.WriteString(line)
		buf.WriteByte('\n')
		text := buf.String()

		var url string
		if matches := urlPattern.FindAllString(text, -1); len(matches) > 0 {
			url = matches[len(matches)-1]
		}
		code := codePattern.FindString(text)
		if url == "" && code == "" {
			continue
		}
		msg := url
		if code != "" {
			msg += fmt.Sprintf(" (code %s)", code)
		}
		if msg == lastMsg {
			continue
		}
		lastMsg = msg
		details := map[string]string{}
		if url != "" {
			details["url"] = url
		}
		if code != "" {
			details["code"] = code
		}
		emit(domain.Event{TunnelID: tunnelID, Timestamp: a.clock.Now(), Kind: domain.EventAuthPrompt, Severity: domain.SeverityInfo, Message: msg, Details: details})
	}

	res := <-proc.Done()
	if res.ExitCode != 0 {
		emit(logEvent(tunnelID, domain.SeverityError, fmt.Sprintf("%s: login failed", profile)))
		return domain.NewError(domain.FailureAuthentication, "auth", fmt.Errorf("aws sso login exited %d", res.ExitCode))
	}

	emit(domain.Event{TunnelID: tunnelID, Timestamp: a.clock.Now(), Kind: domain.EventAuthResult, Severity: domain.SeverityInfo, Message: fmt.Sprintf("%s: login succeeded", profile)})
	return nil
}

// warmIdaptiveSession opens the Idaptive app-click URL (IdP-initiated) so
// the following `aws sso login` doesn't trigger the broken SP-initiated
// redirect. If no browser command is configured, the URL is emitted as an
// auth-prompt event for the UI/CLI to display, and we still wait the warm
// period before attempting login.
func (a *IdaptiveAuth) warmIdaptiveSession(ctx context.Context, tunnelID string, emit func(domain.Event)) error {
	if a.cfg.Browser != "" {
		if _, err := a.runner.Start(process.Spec{Path: a.cfg.Browser, Args: []string{a.cfg.IdpURL}}); err != nil {
			return domain.NewError(domain.FailureDependency, "auth", fmt.Errorf("could not launch browser %q: %w", a.cfg.Browser, err))
		}
		emit(logEvent(tunnelID, domain.SeverityInfo, fmt.Sprintf("warming Idaptive session (%s)", a.cfg.IdpURL)))
	} else {
		emit(domain.Event{
			TunnelID:  tunnelID,
			Timestamp: a.clock.Now(),
			Kind:      domain.EventAuthPrompt,
			Severity:  domain.SeverityWarn,
			Message:   "open this URL to sign in to Idaptive first: " + a.cfg.IdpURL,
			Details:   map[string]string{"url": a.cfg.IdpURL},
		})
	}

	select {
	case <-a.clock.After(a.cfg.warmSeconds()):
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func logEvent(tunnelID string, sev domain.Severity, msg string) domain.Event {
	return domain.Event{TunnelID: tunnelID, Kind: domain.EventLog, Severity: sev, Message: msg}
}
