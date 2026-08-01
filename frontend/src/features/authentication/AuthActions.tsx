import {useState} from 'react'
import {Button} from '@/components/ui/Button'
import {openExternalUrl} from '@/lib/platform/openUrl'

export function OpenBrowserButton({url}: {url: string}) {
  return (
    <Button size="sm" variant="secondary" onClick={() => void openExternalUrl(url)}>
      Open browser
    </Button>
  )
}

export function CopyCodeButton({code}: {code: string}) {
  const [copied, setCopied] = useState(false)
  return (
    <span className="flex items-center gap-1">
      <code className="rounded bg-black/10 px-1.5 py-0.5 font-[var(--font-mono)] dark:bg-white/10">{code}</code>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          void navigator.clipboard.writeText(code)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
      >
        {copied ? 'Copied' : 'Copy code'}
      </Button>
    </span>
  )
}
