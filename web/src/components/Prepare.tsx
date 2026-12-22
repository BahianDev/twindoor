import { useState } from 'react'
import { useApp } from '../app/context'
import { useTask } from '../app/hooks'
import { prepareDemo, type SetupStep } from '../lib/accounts'
import { deployment } from '../lib/deployment'
import { AppError } from '../lib/errors'
import { Button, ErrorNote } from './ui'

/** Opens this browser's test accounts, on whichever page the person arrived at. */
export function Prepare({ onReady }: { onReady?: () => void }) {
  const { t, setAccounts } = useApp()
  const { busy, error, run } = useTask()
  const [step, setStep] = useState<SetupStep>('checking')

  const prepare = () =>
    void run(async () => {
      setAccounts(await prepareDemo(setStep))
      onReady?.()
    })

  return (
    <div className="start">
      <p>{t.home.prepareHint}</p>
      <Button onClick={prepare} disabled={busy || !deployment}>
        {t.home.prepare}
      </Button>
      <p className="busy" role="status">
        {busy ? t.setup[step] : ''}
      </p>
      <ErrorNote
        error={deployment ? error : new AppError('notDeployed')}
        onRetry={deployment ? prepare : undefined}
      />
    </div>
  )
}
