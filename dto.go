package main

import (
	"time"

	"tunneldeck/internal/domain"
	"tunneldeck/providers/awsssm"
)

// TunnelDTO is the frontend-facing, flat shape of a domain.Snapshot — no
// domain or provider types cross the Wails bridge directly.
type TunnelDTO struct {
	ID             string        `json:"id"`
	DisplayName    string        `json:"displayName"`
	Environment    string        `json:"environment"`
	Tags           []string      `json:"tags"`
	State          string        `json:"state"`
	DesiredOn      bool          `json:"desiredOn"`
	Restarts       int           `json:"restarts"`
	UpSince        *string       `json:"upSince,omitempty"` // RFC3339, absent if never up
	LastError      string        `json:"lastError"`
	LocalHost      string        `json:"localHost"`
	LocalPort      int           `json:"localPort"`
	RemoteHost     string        `json:"remoteHost"`
	RemotePort     int           `json:"remotePort"`
	AuthProfileRef string        `json:"authProfileRef"`
	Provider       string        `json:"provider"`
	AWSSSM         *AWSSSMDTO    `json:"awsssm,omitempty"`
	Reconnect      *ReconnectDTO `json:"reconnect,omitempty"`
}

type AWSSSMDTO struct {
	Profile      string `json:"profile"`
	Region       string `json:"region"`
	Target       string `json:"target"`
	DocumentName string `json:"documentName,omitempty"`
}

type ReconnectDTO struct {
	BaseDelayMs   int `json:"baseDelayMs,omitempty"`
	MaxDelayMs    int `json:"maxDelayMs,omitempty"`
	StableResetMs int `json:"stableResetMs,omitempty"`
	ReadyGraceMs  int `json:"readyGraceMs,omitempty"`
}

// EventDTO is the frontend-facing shape of a domain.Event. Auth-prompt
// events carry the verification URL/code as separate Details entries
// ("url", "code") so the UI never has to regex-parse Message.
type EventDTO struct {
	TunnelID     string            `json:"tunnelId"`
	Timestamp    string            `json:"timestamp"` // RFC3339
	Kind         string            `json:"kind"`
	Severity     string            `json:"severity"`
	Message      string            `json:"message"`
	RetryAttempt int               `json:"retryAttempt,omitempty"`
	NextDelayMs  int               `json:"nextDelayMs,omitempty"`
	Details      map[string]string `json:"details,omitempty"`
}

func toTunnelDTO(snap domain.Snapshot) TunnelDTO {
	spec := snap.Spec
	dto := TunnelDTO{
		ID:             spec.ID,
		DisplayName:    spec.DisplayName,
		Environment:    spec.Environment,
		Tags:           spec.Tags,
		State:          string(snap.State),
		DesiredOn:      snap.DesiredOn,
		Restarts:       snap.Restarts,
		LastError:      snap.LastError,
		LocalHost:      spec.Local.Host,
		LocalPort:      spec.Local.Port,
		RemoteHost:     spec.Remote.Host,
		RemotePort:     spec.Remote.Port,
		AuthProfileRef: spec.AuthProfileRef,
		Provider:       spec.ProviderName,
	}
	if snap.UpSince != nil {
		s := snap.UpSince.Format(time.RFC3339)
		dto.UpSince = &s
	}
	if cfg, ok := spec.ProviderConfig.(awsssm.Config); ok {
		dto.AWSSSM = &AWSSSMDTO{Profile: cfg.Profile, Region: cfg.Region, Target: cfg.Target, DocumentName: cfg.DocumentName}
	}
	if spec.Reconnect != (domain.ReconnectPolicy{}) {
		dto.Reconnect = &ReconnectDTO{
			BaseDelayMs:   int(spec.Reconnect.BaseDelay / time.Millisecond),
			MaxDelayMs:    int(spec.Reconnect.MaxDelay / time.Millisecond),
			StableResetMs: int(spec.Reconnect.StableResetAfter / time.Millisecond),
			ReadyGraceMs:  int(spec.Reconnect.ReadyGrace / time.Millisecond),
		}
	}
	return dto
}

func toEventDTO(e domain.Event) EventDTO {
	return EventDTO{
		TunnelID:     e.TunnelID,
		Timestamp:    e.Timestamp.Format(time.RFC3339Nano),
		Kind:         string(e.Kind),
		Severity:     string(e.Severity),
		Message:      e.Message,
		RetryAttempt: e.RetryAttempt,
		NextDelayMs:  int(e.NextDelay / time.Millisecond),
		Details:      e.Details,
	}
}

// TunnelInput is what the frontend submits when adding/editing a tunnel.
type TunnelInput struct {
	ID             string        `json:"id"`
	DisplayName    string        `json:"displayName"`
	Environment    string        `json:"environment"`
	Tags           []string      `json:"tags"`
	LocalHost      string        `json:"localHost"`
	LocalPort      int           `json:"localPort"`
	RemoteHost     string        `json:"remoteHost"`
	RemotePort     int           `json:"remotePort"`
	AuthProfileRef string        `json:"authProfileRef"`
	AWSSSM         AWSSSMDTO     `json:"awsssm"`
	Reconnect      *ReconnectDTO `json:"reconnect,omitempty"`
}

func (in TunnelInput) toSpec() domain.TunnelSpec {
	spec := domain.TunnelSpec{
		ID:             in.ID,
		DisplayName:    in.DisplayName,
		Environment:    in.Environment,
		Tags:           in.Tags,
		Local:          domain.Endpoint{Host: in.LocalHost, Port: in.LocalPort},
		Remote:         domain.Endpoint{Host: in.RemoteHost, Port: in.RemotePort},
		ProviderName:   "awsssm",
		AuthProfileRef: in.AuthProfileRef,
		ProviderConfig: awsssm.Config{
			Profile:      in.AWSSSM.Profile,
			Region:       in.AWSSSM.Region,
			Target:       in.AWSSSM.Target,
			DocumentName: in.AWSSSM.DocumentName,
		},
	}
	if in.Reconnect != nil {
		spec.Reconnect = domain.ReconnectPolicy{
			BaseDelay:        time.Duration(in.Reconnect.BaseDelayMs) * time.Millisecond,
			MaxDelay:         time.Duration(in.Reconnect.MaxDelayMs) * time.Millisecond,
			StableResetAfter: time.Duration(in.Reconnect.StableResetMs) * time.Millisecond,
			ReadyGrace:       time.Duration(in.Reconnect.ReadyGraceMs) * time.Millisecond,
		}
	}
	return spec
}
