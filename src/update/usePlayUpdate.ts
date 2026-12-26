import { useCallback, useEffect, useState } from 'react'
import { afterAnswer, checkUpdate, installUpdate, onUpdateChange, shownStatus, startUpdate, type UpdateStatus } from './playUpdate'

/** The update notice's state: checked at launch and whenever the app comes back to the front. */
export function usePlayUpdate() {
  const [status, setStatus] = useState<UpdateStatus>('none')
  const [declined, setDeclined] = useState(false)

  useEffect(() => {
    let live = true
    const check = () => {
      if (document.visibilityState !== 'visible') return
      void checkUpdate().then((s) => {
        if (live) setStatus(s)
      })
    }
    check()
    document.addEventListener('visibilitychange', check)
    const stop = onUpdateChange(setStatus)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', check)
      stop()
    }
  }, [])

  const start = useCallback(() => {
    void startUpdate().then((accepted) => {
      setDeclined(!accepted)
      setStatus((now) => afterAnswer(now, accepted))
    })
  }, [])
  const install = useCallback(() => void installUpdate(), [])

  return { status: shownStatus(status, declined), start, install }
}
