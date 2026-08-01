package config

import (
	"os"
	"path/filepath"
	"testing"
)

func TestResolve_EnvOverrideWins(t *testing.T) {
	t.Setenv(envOverride, "/some/explicit/path.yaml")
	got, err := Resolve()
	if err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if got != "/some/explicit/path.yaml" {
		t.Fatalf("expected env override to win, got %q", got)
	}
}

func TestResolve_PrefersCwdConfigOverUserDir(t *testing.T) {
	t.Setenv(envOverride, "")
	dir := t.TempDir()
	t.Chdir(dir)

	cwdConfig := filepath.Join(dir, fileName)
	if err := os.WriteFile(cwdConfig, []byte("schemaVersion: 1\n"), 0o644); err != nil {
		t.Fatalf("seed cwd config: %v", err)
	}

	got, err := Resolve()
	if err != nil {
		t.Fatalf("Resolve: %v", err)
	}
	if got != cwdConfig {
		t.Fatalf("expected project-relative config to win, got %q", got)
	}
}

func TestEnsureConfig_CreatesEmptyValidConfigOnce(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "nested", "config.yaml")

	if err := EnsureConfig(path); err != nil {
		t.Fatalf("EnsureConfig: %v", err)
	}
	loaded, err := Load(path)
	if err != nil {
		t.Fatalf("expected a valid empty config, got load error: %v", err)
	}
	if len(loaded.Tunnels) != 0 {
		t.Fatalf("expected no tunnels in a fresh config, got %d", len(loaded.Tunnels))
	}

	// A second call must not clobber an existing file with a fresh empty one.
	if err := Save(path, sampleFile()); err != nil {
		t.Fatalf("seeding real content: %v", err)
	}
	if err := EnsureConfig(path); err != nil {
		t.Fatalf("second EnsureConfig: %v", err)
	}
	loaded, err = Load(path)
	if err != nil {
		t.Fatalf("Load after second EnsureConfig: %v", err)
	}
	if len(loaded.Tunnels) != 1 {
		t.Fatalf("expected EnsureConfig to leave existing content alone, got %d tunnels", len(loaded.Tunnels))
	}
}
