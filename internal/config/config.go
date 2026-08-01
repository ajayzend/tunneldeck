// Package config loads and strictly validates TunnelDeck's versioned YAML
// configuration, normalizing it into domain.TunnelSpec values and a
// provider-specific config (currently only awsssm.Config) before anything
// downstream ever sees raw YAML. Config here is data only — it holds
// profile references, not credentials.
package config

import (
	"bytes"
	"fmt"
	"os"
	"time"

	"gopkg.in/yaml.v3"

	"tunneldeck/internal/domain"
	"tunneldeck/providers/awsssm"
)

// SupportedSchemaVersion is the only schemaVersion this build accepts.
// Bump it (and add a migration) when the schema changes incompatibly.
const SupportedSchemaVersion = 1

// File is TunnelDeck's normalized, validated configuration.
type File struct {
	AWSAuth awsssm.IdaptiveAuthConfig
	Tunnels []domain.TunnelSpec
}

type rawFile struct {
	SchemaVersion int         `yaml:"schemaVersion"`
	AWSAuth       *rawAWSAuth `yaml:"awsAuth,omitempty"`
	Tunnels       []rawTunnel `yaml:"tunnels"`
}

type rawAWSAuth struct {
	IdpURL      string `yaml:"idpUrl"`
	Browser     string `yaml:"browser"`
	WarmSeconds int    `yaml:"warmSeconds"`
}

type rawEndpoint struct {
	Host string `yaml:"host"`
	Port int    `yaml:"port"`
}

type rawReconnect struct {
	BaseDelayMs   int `yaml:"baseDelayMs"`
	MaxDelayMs    int `yaml:"maxDelayMs"`
	StableResetMs int `yaml:"stableResetMs"`
	ReadyGraceMs  int `yaml:"readyGraceMs"`
}

type rawAWSSSM struct {
	Profile      string `yaml:"profile"`
	Region       string `yaml:"region"`
	Target       string `yaml:"target"`
	DocumentName string `yaml:"documentName"`
}

type rawTunnel struct {
	ID             string        `yaml:"id"`
	DisplayName    string        `yaml:"displayName"`
	Environment    string        `yaml:"environment"`
	Tags           []string      `yaml:"tags"`
	Local          rawEndpoint   `yaml:"local"`
	Remote         rawEndpoint   `yaml:"remote"`
	Provider       string        `yaml:"provider"`
	AuthProfileRef string        `yaml:"authProfileRef"`
	AWSSSM         *rawAWSSSM    `yaml:"awsssm,omitempty"`
	Reconnect      *rawReconnect `yaml:"reconnect,omitempty"`
}

func configErr(format string, args ...any) error {
	return domain.NewError(domain.FailureConfiguration, "config", fmt.Errorf(format, args...))
}

// Load reads and validates a config file from disk.
func Load(path string) (*File, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, configErr("reading %s: %w", path, err)
	}
	f, err := Parse(data)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	return f, nil
}

// Parse validates and normalizes raw YAML bytes. Exported separately from
// Load so tests don't need a file on disk.
func Parse(data []byte) (*File, error) {
	dec := yaml.NewDecoder(bytes.NewReader(data))
	dec.KnownFields(true) // reject unknown fields

	var raw rawFile
	if err := dec.Decode(&raw); err != nil {
		return nil, configErr("parsing config: %w", err)
	}

	if raw.SchemaVersion != SupportedSchemaVersion {
		return nil, configErr("unsupported schemaVersion %d (expected %d)", raw.SchemaVersion, SupportedSchemaVersion)
	}

	f := &File{}
	if raw.AWSAuth != nil {
		f.AWSAuth = awsssm.IdaptiveAuthConfig{
			IdpURL:      raw.AWSAuth.IdpURL,
			Browser:     raw.AWSAuth.Browser,
			WarmSeconds: time.Duration(raw.AWSAuth.WarmSeconds) * time.Second,
		}
	}

	seenIDs := make(map[string]bool)
	seenLocalPorts := make(map[int]string)

	for i, rt := range raw.Tunnels {
		spec, err := normalizeTunnel(i, rt)
		if err != nil {
			return nil, err
		}
		if seenIDs[spec.ID] {
			return nil, configErr("tunnels[%d]: duplicate id %q", i, spec.ID)
		}
		seenIDs[spec.ID] = true

		if prev, ok := seenLocalPorts[spec.Local.Port]; ok {
			return nil, configErr("tunnels[%d] (%q): localPort %d is already used by %q", i, spec.ID, spec.Local.Port, prev)
		}
		seenLocalPorts[spec.Local.Port] = spec.ID

		f.Tunnels = append(f.Tunnels, spec)
	}

	return f, nil
}

var validEnvironments = map[string]bool{"dev": true, "stage": true, "prod": true}

func normalizeTunnel(i int, rt rawTunnel) (domain.TunnelSpec, error) {
	where := fmt.Sprintf("tunnels[%d]", i)
	req := func(field, value string) error {
		if value == "" {
			return configErr("%s: missing %s", where, field)
		}
		return nil
	}

	if err := req("id", rt.ID); err != nil {
		return domain.TunnelSpec{}, err
	}
	where = fmt.Sprintf("tunnels[%d] (%q)", i, rt.ID)

	if err := req("environment", rt.Environment); err != nil {
		return domain.TunnelSpec{}, err
	}
	if !validEnvironments[rt.Environment] {
		return domain.TunnelSpec{}, configErr("%s: invalid environment %q (expected dev, stage, or prod)", where, rt.Environment)
	}
	if err := req("provider", rt.Provider); err != nil {
		return domain.TunnelSpec{}, err
	}
	if err := req("authProfileRef", rt.AuthProfileRef); err != nil {
		return domain.TunnelSpec{}, err
	}
	if err := req("remote.host", rt.Remote.Host); err != nil {
		return domain.TunnelSpec{}, err
	}
	if !validPort(rt.Remote.Port) {
		return domain.TunnelSpec{}, configErr("%s: invalid remote.port %d", where, rt.Remote.Port)
	}
	if !validPort(rt.Local.Port) {
		return domain.TunnelSpec{}, configErr("%s: invalid local.port %d", where, rt.Local.Port)
	}

	spec := domain.TunnelSpec{
		ID:             rt.ID,
		DisplayName:    displayNameOr(rt.DisplayName, rt.ID),
		Environment:    rt.Environment,
		Tags:           rt.Tags,
		Local:          domain.Endpoint{Host: loopbackOr(rt.Local.Host), Port: rt.Local.Port},
		Remote:         domain.Endpoint{Host: rt.Remote.Host, Port: rt.Remote.Port},
		ProviderName:   rt.Provider,
		AuthProfileRef: rt.AuthProfileRef,
		Reconnect:      normalizeReconnect(rt.Reconnect),
	}

	switch rt.Provider {
	case "awsssm":
		if rt.AWSSSM == nil {
			return domain.TunnelSpec{}, configErr("%s: missing awsssm config for provider \"awsssm\"", where)
		}
		if err := req("awsssm.profile", rt.AWSSSM.Profile); err != nil {
			return domain.TunnelSpec{}, err
		}
		if err := req("awsssm.region", rt.AWSSSM.Region); err != nil {
			return domain.TunnelSpec{}, err
		}
		if err := req("awsssm.target", rt.AWSSSM.Target); err != nil {
			return domain.TunnelSpec{}, err
		}
		spec.ProviderConfig = awsssm.Config{
			Profile:      rt.AWSSSM.Profile,
			Region:       rt.AWSSSM.Region,
			Target:       rt.AWSSSM.Target,
			DocumentName: rt.AWSSSM.DocumentName,
		}
	default:
		return domain.TunnelSpec{}, configErr("%s: unsupported provider %q", where, rt.Provider)
	}

	return spec, nil
}

func normalizeReconnect(r *rawReconnect) domain.ReconnectPolicy {
	if r == nil {
		return domain.ReconnectPolicy{}
	}
	return domain.ReconnectPolicy{
		BaseDelay:        time.Duration(r.BaseDelayMs) * time.Millisecond,
		MaxDelay:         time.Duration(r.MaxDelayMs) * time.Millisecond,
		StableResetAfter: time.Duration(r.StableResetMs) * time.Millisecond,
		ReadyGrace:       time.Duration(r.ReadyGraceMs) * time.Millisecond,
	}
}

func validPort(p int) bool { return p >= 1 && p <= 65535 }

func displayNameOr(name, fallback string) string {
	if name != "" {
		return name
	}
	return fallback
}

func loopbackOr(host string) string {
	if host != "" {
		return host
	}
	return "127.0.0.1"
}
