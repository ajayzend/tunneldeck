// Command tunneldeck is TunnelDeck's desktop client (Wails + React). It
// wires the same application core as cmd/tdctl (via internal/bootstrap) —
// the two clients can never end up wiring the core differently.
package main

import (
	"context"
	"embed"
	"fmt"
	"os"
	"runtime"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"

	"tunneldeck/internal/bootstrap"
	"tunneldeck/internal/config"
	"tunneldeck/internal/platform/diag"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "tunneldeck:", err)
		os.Exit(1)
	}
}

func run() error {
	if runtime.GOOS == "windows" {
		report := diag.Run()
		var missing []string
		for _, check := range report.Checks {
			if !check.Found {
				missing = append(missing, check.Name)
			}
		}
		if len(missing) > 0 {
			fmt.Fprintf(os.Stderr, "tunneldeck: Windows preflight: missing %s on PATH; open Diagnostics in the app for setup help\n", missing)
		}
	}

	configPath, err := config.Resolve()
	if err != nil {
		return err
	}
	if err := config.EnsureConfig(configPath); err != nil {
		return err
	}
	cfg, err := config.Load(configPath)
	if err != nil {
		return err
	}

	appCtx, cancel := context.WithCancel(context.Background())
	defer cancel()

	wired, err := bootstrap.Wire(appCtx, cfg, configPath)
	if err != nil {
		return err
	}
	for _, skipped := range wired.Skipped {
		fmt.Fprintf(os.Stderr, "tunneldeck: skipping tunnel %q: %s\n", skipped.ID, skipped.Reason)
	}

	app := NewApp(wired.Service)

	return wails.Run(&options.App{
		Title:  "TunnelDeck",
		Width:  1100,
		Height: 750,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		BackgroundColour: &options.RGBA{R: 17, G: 17, B: 20, A: 1},
		OnStartup:        app.startup,
		OnShutdown:       app.shutdown,
		Bind: []interface{}{
			app,
		},
	})
}
