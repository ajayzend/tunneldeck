import {create} from 'zustand'

export interface AuthPromptState {
  tunnelId: string
  message: string
  url?: string
  code?: string
  startedAt: string
}

interface AuthState {
  /** Background prompts shown in the passive banner. */
  prompts: Record<string, AuthPromptState>
  /** Set when a prompt was triggered by a direct user action (e.g.
   * clicking Start) and should interrupt with a modal instead of just
   * appearing in the banner. */
  activeDialogTunnelId: string | null
  upsert: (prompt: AuthPromptState) => void
  resolve: (tunnelId: string) => void
  openDialog: (tunnelId: string) => void
  closeDialog: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  prompts: {},
  activeDialogTunnelId: null,

  upsert(prompt) {
    set((s) => ({prompts: {...s.prompts, [prompt.tunnelId]: prompt}}))
  },
  resolve(tunnelId) {
    set((s) => {
      const next = {...s.prompts}
      delete next[tunnelId]
      return {
        prompts: next,
        activeDialogTunnelId: s.activeDialogTunnelId === tunnelId ? null : s.activeDialogTunnelId,
      }
    })
  },
  openDialog: (tunnelId) => set({activeDialogTunnelId: tunnelId}),
  closeDialog: () => set({activeDialogTunnelId: null}),
}))
