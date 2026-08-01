package main

import (
	"context"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"tunneldeck/internal/application"
	"tunneldeck/internal/platform/diag"
)

const shutdownGrace = 10 * time.Second

// App is TunnelDeck's Wails-bound application struct — the desktop
// client's only entry point into the application core. It adds no
// behavior beyond translating to/from DTOs and forwarding events; all
// tunnel lifecycle logic lives in internal/application and below.
type App struct {
	ctx context.Context
	svc *application.Service
}

func NewApp(svc *application.Service) *App {
	return &App{svc: svc}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	go a.forwardEvents()
}

func (a *App) shutdown(context.Context) {
	stopCtx, cancel := context.WithTimeout(context.Background(), shutdownGrace)
	defer cancel()
	_ = a.svc.StopAll(stopCtx)
}

func (a *App) forwardEvents() {
	for e := range a.svc.Events() {
		runtime.EventsEmit(a.ctx, "tunnel:event", toEventDTO(e))
	}
}

// ListTunnels returns every registered tunnel's current snapshot.
func (a *App) ListTunnels() []TunnelDTO {
	snaps := a.svc.List()
	out := make([]TunnelDTO, 0, len(snaps))
	for _, s := range snaps {
		out = append(out, toTunnelDTO(s))
	}
	return out
}

func (a *App) StartTunnel(id string) error { return a.svc.Start(id) }

func (a *App) StopTunnel(id string) error { return a.svc.Stop(a.ctx, id) }

func (a *App) AddTunnel(input TunnelInput) error { return a.svc.AddTunnel(input.toSpec()) }

func (a *App) UpdateTunnel(input TunnelInput) error {
	return a.svc.UpdateTunnel(a.ctx, input.toSpec())
}

func (a *App) RemoveTunnel(id string) error { return a.svc.RemoveTunnel(a.ctx, id) }

func (a *App) GetDiagnostics() diag.Report { return a.svc.Diagnostics() }

func (a *App) GetConfigPath() string { return a.svc.ConfigPath() }
