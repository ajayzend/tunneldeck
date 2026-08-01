package config

import (
	"fmt"
	"os"
	"path/filepath"
	"time"

	"gopkg.in/yaml.v3"

	"tunneldeck/internal/domain"
	"tunneldeck/providers/awsssm"
)

// Save validates f, then atomically writes it to path as YAML — used by
// tunnel add/edit/delete flows so the file on disk is always the durable
// source of truth. It never writes something it can't load back: the
// marshaled bytes are re-parsed through Parse before anything touches
// disk. If a file already exists at path, it is copied to path+".bak"
// first.
func Save(path string, f *File) error {
	raw, err := toRaw(f)
	if err != nil {
		return configErr("preparing config for save: %w", err)
	}

	data, err := yaml.Marshal(raw)
	if err != nil {
		return configErr("marshaling config: %w", err)
	}

	if _, err := Parse(data); err != nil {
		return fmt.Errorf("refusing to save an invalid config: %w", err)
	}

	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return configErr("creating directory %s: %w", dir, err)
	}

	if _, err := os.Stat(path); err == nil {
		if err := copyFile(path, path+".bak"); err != nil {
			return configErr("backing up %s: %w", path, err)
		}
	} else if !os.IsNotExist(err) {
		return configErr("checking %s: %w", path, err)
	}

	tmp, err := os.CreateTemp(dir, ".config-*.yaml.tmp")
	if err != nil {
		return configErr("creating temp file: %w", err)
	}
	tmpPath := tmp.Name()
	defer os.Remove(tmpPath) // no-op once the rename below succeeds

	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return configErr("writing temp file: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return configErr("closing temp file: %w", err)
	}
	if err := os.Rename(tmpPath, path); err != nil {
		return configErr("renaming temp file into place: %w", err)
	}
	return nil
}

func copyFile(src, dst string) error {
	data, err := os.ReadFile(src)
	if err != nil {
		return err
	}
	return os.WriteFile(dst, data, 0o644)
}

// toRaw is the inverse of normalizeTunnel/Parse: it converts a validated
// File back into the YAML-shaped structs.
func toRaw(f *File) (*rawFile, error) {
	raw := &rawFile{SchemaVersion: SupportedSchemaVersion}

	if f.AWSAuth.IdpURL != "" || f.AWSAuth.Browser != "" || f.AWSAuth.WarmSeconds != 0 {
		raw.AWSAuth = &rawAWSAuth{
			IdpURL:      f.AWSAuth.IdpURL,
			Browser:     f.AWSAuth.Browser,
			WarmSeconds: int(f.AWSAuth.WarmSeconds / time.Second),
		}
	}

	for i, spec := range f.Tunnels {
		rt, err := tunnelToRaw(spec)
		if err != nil {
			return nil, fmt.Errorf("tunnels[%d] (%q): %w", i, spec.ID, err)
		}
		raw.Tunnels = append(raw.Tunnels, rt)
	}
	return raw, nil
}

func tunnelToRaw(spec domain.TunnelSpec) (rawTunnel, error) {
	rt := rawTunnel{
		ID:             spec.ID,
		DisplayName:    spec.DisplayName,
		Environment:    spec.Environment,
		Tags:           spec.Tags,
		Local:          rawEndpoint{Host: spec.Local.Host, Port: spec.Local.Port},
		Remote:         rawEndpoint{Host: spec.Remote.Host, Port: spec.Remote.Port},
		Provider:       spec.ProviderName,
		AuthProfileRef: spec.AuthProfileRef,
		Reconnect:      reconnectToRaw(spec.Reconnect),
	}

	switch cfg := spec.ProviderConfig.(type) {
	case awsssm.Config:
		rt.AWSSSM = &rawAWSSSM{
			Profile:      cfg.Profile,
			Region:       cfg.Region,
			Target:       cfg.Target,
			DocumentName: cfg.DocumentName,
		}
	default:
		return rawTunnel{}, fmt.Errorf("unsupported provider config type %T for provider %q", spec.ProviderConfig, spec.ProviderName)
	}

	return rt, nil
}

func reconnectToRaw(p domain.ReconnectPolicy) *rawReconnect {
	if p == (domain.ReconnectPolicy{}) {
		return nil
	}
	return &rawReconnect{
		BaseDelayMs:   int(p.BaseDelay / time.Millisecond),
		MaxDelayMs:    int(p.MaxDelay / time.Millisecond),
		StableResetMs: int(p.StableResetAfter / time.Millisecond),
		ReadyGraceMs:  int(p.ReadyGrace / time.Millisecond),
	}
}
