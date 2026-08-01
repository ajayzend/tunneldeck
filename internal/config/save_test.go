package config

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"tunneldeck/internal/domain"
	"tunneldeck/providers/awsssm"
)

func sampleFile() *File {
	return &File{
		AWSAuth: awsssm.IdaptiveAuthConfig{IdpURL: "https://idp.example/click", Browser: "open", WarmSeconds: 7 * time.Second},
		Tunnels: []domain.TunnelSpec{
			{
				ID:             "t1",
				DisplayName:    "T1",
				Environment:    "dev",
				Tags:           []string{"db"},
				Local:          domain.Endpoint{Host: "127.0.0.1", Port: 5432},
				Remote:         domain.Endpoint{Host: "db.internal", Port: 5432},
				ProviderName:   "awsssm",
				AuthProfileRef: "profile-a",
				ProviderConfig: awsssm.Config{Profile: "profile-a", Region: "us-east-1", Target: "mi-1"},
			},
		},
	}
}

func TestSaveThenLoad_RoundTrips(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "config.yaml")
	orig := sampleFile()

	if err := Save(path, orig); err != nil {
		t.Fatalf("Save: %v", err)
	}
	loaded, err := Load(path)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if len(loaded.Tunnels) != 1 {
		t.Fatalf("expected 1 tunnel, got %d", len(loaded.Tunnels))
	}

	got := loaded.Tunnels[0]
	want := orig.Tunnels[0]
	if got.ID != want.ID || got.DisplayName != want.DisplayName || got.Environment != want.Environment {
		t.Fatalf("round-trip mismatch: got %+v, want %+v", got, want)
	}
	if got.Remote != want.Remote || got.Local != want.Local {
		t.Fatalf("endpoint round-trip mismatch: got %+v, want %+v", got, want)
	}

	gotCfg, ok := got.ProviderConfig.(awsssm.Config)
	if !ok {
		t.Fatalf("expected awsssm.Config, got %T", got.ProviderConfig)
	}
	wantCfg := want.ProviderConfig.(awsssm.Config)
	if gotCfg != wantCfg {
		t.Fatalf("provider config mismatch: got %+v, want %+v", gotCfg, wantCfg)
	}
	if loaded.AWSAuth != orig.AWSAuth {
		t.Fatalf("awsAuth mismatch: got %+v, want %+v", loaded.AWSAuth, orig.AWSAuth)
	}
}

func TestSave_CreatesBackupOfExistingFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "config.yaml")
	if err := Save(path, &File{}); err != nil {
		t.Fatalf("initial Save: %v", err)
	}

	if err := Save(path, sampleFile()); err != nil {
		t.Fatalf("second Save: %v", err)
	}

	backup := path + ".bak"
	data, err := os.ReadFile(backup)
	if err != nil {
		t.Fatalf("expected backup file: %v", err)
	}
	// The backup must be the FIRST version (empty tunnels), not the second.
	backupFile, err := Parse(data)
	if err != nil {
		t.Fatalf("parsing backup: %v", err)
	}
	if len(backupFile.Tunnels) != 0 {
		t.Fatalf("expected backup to have 0 tunnels, got %d", len(backupFile.Tunnels))
	}
}

func TestSave_RefusesUnsupportedProviderConfig(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "config.yaml")

	bad := &File{Tunnels: []domain.TunnelSpec{
		{
			ID: "t1", Environment: "dev", AuthProfileRef: "p",
			Remote: domain.Endpoint{Host: "h", Port: 1}, Local: domain.Endpoint{Port: 1},
			ProviderName: "unsupported-provider",
		},
	}}
	if err := Save(path, bad); err == nil {
		t.Fatalf("expected an error for an unsupported provider config")
	}
	if _, statErr := os.Stat(path); !os.IsNotExist(statErr) {
		t.Fatalf("expected no file to be written on failure")
	}
}

func TestSave_RefusesDuplicateTunnelIDs(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "config.yaml")

	dup := sampleFile()
	dup.Tunnels = append(dup.Tunnels, dup.Tunnels[0])

	if err := Save(path, dup); err == nil {
		t.Fatalf("expected an error for duplicate tunnel ids")
	}
	if _, statErr := os.Stat(path); !os.IsNotExist(statErr) {
		t.Fatalf("expected no file to be written on failure")
	}
}
