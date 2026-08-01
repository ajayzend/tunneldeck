// Command tdctl is TunnelDeck's headless CLI harness: the minimal client
// used to prove the supervisor's reconnect and AWS SSO auth behavior end
// to end before any desktop UI exists (roadmap Phase 1).
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"syscall"
	"time"

	"tunneldeck/internal/bootstrap"
	"tunneldeck/internal/config"
	"tunneldeck/internal/domain"
)

const shutdownGrace = 10 * time.Second

func main() {
	configPath := flag.String("config", "", "path to tunneldeck config yaml (required)")
	all := flag.Bool("all", false, "start every tunnel in the config")
	flag.Parse()

	if *configPath == "" {
		fmt.Fprintln(os.Stderr, "tdctl: -config is required")
		os.Exit(2)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if err := run(ctx, *configPath, *all, flag.Args()); err != nil {
		fmt.Fprintln(os.Stderr, "tdctl:", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, configPath string, all bool, ids []string) error {
	cfg, err := config.Load(configPath)
	if err != nil {
		return err
	}

	wired, err := bootstrap.Wire(ctx, cfg, configPath)
	if err != nil {
		return err
	}
	svc := wired.Service
	for _, skipped := range wired.Skipped {
		fmt.Fprintf(os.Stderr, "tdctl: skipping tunnel %q: %s\n", skipped.ID, skipped.Reason)
	}

	toStart := ids
	if all || len(ids) == 0 {
		toStart = wired.Registered
	}

	go printEvents(svc.Events())

	for _, id := range toStart {
		if err := svc.Start(id); err != nil {
			fmt.Fprintf(os.Stderr, "tdctl: start %s: %v\n", id, err)
		}
	}

	<-ctx.Done()
	fmt.Println("tdctl: shutting down…")

	stopCtx, cancel := context.WithTimeout(context.Background(), shutdownGrace)
	defer cancel()
	return svc.StopAll(stopCtx)
}

func printEvents(events <-chan domain.Event) {
	for e := range events {
		ts := e.Timestamp
		if ts.IsZero() {
			ts = time.Now()
		}
		line := fmt.Sprintf("[%s] %-24s %-6s %s", ts.Format("15:04:05.000"), e.TunnelID, e.Severity, e.Message)
		if e.Kind == domain.EventLog && e.NextDelay > 0 {
			line += fmt.Sprintf(" (attempt %d, retry in %s)", e.RetryAttempt, e.NextDelay.Round(10*time.Millisecond))
		}
		fmt.Println(line)
	}
}
