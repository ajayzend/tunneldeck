import {create} from 'zustand'
import {backend} from '@/lib/backend'
import type {Settings} from '@/lib/backend'

interface SettingsState {
  settings: Settings | null
  loading: boolean
  load: () => Promise<void>
  update: (patch: Partial<Settings>) => Promise<void>
}

export const useSettingsStore = create<SettingsState>((set) => ({
  settings: null,
  loading: true,

  async load() {
    const settings = await backend.getSettings()
    set({settings, loading: false})
    applyTheme(settings.theme)
  },
  async update(patch) {
    const settings = await backend.updateSettings(patch)
    set({settings})
    if (patch.theme) applyTheme(settings.theme)
  },
}))

function applyTheme(theme: Settings['theme']) {
  const root = document.documentElement
  if (theme === 'system') {
    root.removeAttribute('data-theme')
  } else {
    root.setAttribute('data-theme', theme)
  }
}
