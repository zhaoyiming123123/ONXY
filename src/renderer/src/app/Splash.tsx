import { useEffect, useState } from 'react'
import styles from './Splash.module.css'

const SPLASH_SRC = new URL('splash.html', window.location.href).href

export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const onMessage = (event: MessageEvent): void => {
      if (event.data && event.data.type === 'onxy-splash-done') {
        setLeaving(true)
      }
    }
    window.addEventListener('message', onMessage)
    const fallback = window.setTimeout(() => setLeaving(true), 6000)
    return () => {
      window.removeEventListener('message', onMessage)
      window.clearTimeout(fallback)
    }
  }, [])

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(onDone, 240)
    return () => window.clearTimeout(timer)
  }, [leaving, onDone])

  return (
    <div
      className={[styles.splash, leaving ? styles.leaving : ''].join(' ')}
      role="status"
      aria-label="正在启动 ONXY"
    >
      <iframe
        className={styles.frame}
        src={SPLASH_SRC}
        title="ONXY 启动动画"
        sandbox="allow-scripts allow-same-origin"
      />
      <span className={styles.hint}>点击跳过</span>
    </div>
  )
}
