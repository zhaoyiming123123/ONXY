import { useEffect, useState } from 'react'
import { Shell } from './app/Shell'
import { Splash } from './app/Splash'

const SPLASH_MODE_KEY = 'onxy.splash.mode'
const SPLASH_SEEN_KEY = 'onxy.splash.seen.v2'

function readSplashMode(): 'once' | 'always' {
  try {
    return localStorage.getItem(SPLASH_MODE_KEY) === 'always' ? 'always' : 'once'
  } catch {
    return 'once'
  }
}

export default function App() {
  const [showSplash, setShowSplash] = useState(() => {
    if (readSplashMode() === 'always') return true
    try {
      return localStorage.getItem(SPLASH_SEEN_KEY) !== '1'
    } catch {
      return true
    }
  })

  useEffect(() => {
    const replay = (): void => setShowSplash(true)
    window.addEventListener('onxy:replay-splash', replay)
    void window.nenux.config
      .get()
      .then((config) => {
        try {
          localStorage.setItem(SPLASH_MODE_KEY, config.appearance.splashMode)
        } catch {
          // ignore
        }
      })
      .catch(() => undefined)
    return () => window.removeEventListener('onxy:replay-splash', replay)
  }, [])

  function finishSplash(): void {
    setShowSplash(false)
    try {
      localStorage.setItem(SPLASH_SEEN_KEY, '1')
    } catch {
      // 忽略存储失败，本次仍正常进入主界面。
    }
  }

  return (
    <div className="app-root">
      <Shell />
      {showSplash ? <Splash onDone={finishSplash} /> : null}
    </div>
  )
}
