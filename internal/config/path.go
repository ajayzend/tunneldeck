package config

import (
	"os"
	"path/filepath"
)

const (
	envOverride = "TUNNELDECK_CONFIG"
	appDirName  = "tunneldeck"
	fileName    = "config.yaml"
)

// Resolve returns the config path TunnelDeck should use, in priority order:
//  1. $TUNNELDECK_CONFIG, if set.
//  2. ./config.yaml in the current working directory (project-level — this
//     is what a local checkout with its own config.yaml keeps using).
//  3. The OS user-config directory (user-level), e.g.
//     ~/Library/Application Support/tunneldeck/config.yaml on macOS.
//
// This lets a project-relative config.yaml (as used during local
// development) coexist with a proper per-user config for an installed
// desktop build, per architecture.md's "user-level and project-level
// configuration with documented precedence."
func Resolve() (string, error) {
	if p := os.Getenv(envOverride); p != "" {
		return p, nil
	}

	if cwd, err := os.Getwd(); err == nil {
		candidate := filepath.Join(cwd, fileName)
		if _, err := os.Stat(candidate); err == nil {
			return candidate, nil
		}
	}

	dir, err := os.UserConfigDir()
	if err != nil {
		return "", configErr("resolving user config directory: %w", err)
	}
	return filepath.Join(dir, appDirName, fileName), nil
}

// EnsureConfig creates an empty, valid config at path if nothing exists
// there yet. It deliberately does not seed config.example.yaml's
// placeholders — those would just fail to connect and confuse a fresh
// install. The desktop app's add-tunnel flow is how a user populates an
// empty config from here.
func EnsureConfig(path string) error {
	if _, err := os.Stat(path); err == nil {
		return nil
	} else if !os.IsNotExist(err) {
		return configErr("checking %s: %w", path, err)
	}
	return Save(path, &File{})
}
