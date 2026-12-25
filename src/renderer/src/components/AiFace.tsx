import styles from './AiFace.module.css'

export type AiFaceState = 'idle' | 'ready' | 'working'

/**
 * 简约几何 AI 小脸。状态必须由真实模型/生成状态驱动：
 * idle = 未加载；ready = 已加载空闲；working = 正在生成。
 */
export function AiFace({ state, label }: { state: AiFaceState; label: string }) {
  return (
    <div
      className={[styles.face, styles[state]].join(' ')}
      role="img"
      aria-label={`AI 状态：${label}`}
    >
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <rect className={styles.head} x="18" y="18" width="84" height="84" rx="28" />
        <path className={styles.antenna} d="M60 18V10" />
        <circle className={styles.antennaDot} cx="60" cy="8" r="3" />

        <g className={styles.eyesClosed}>
          <path d="M36 58 Q43 51 50 58" />
          <path d="M70 58 Q77 51 84 58" />
        </g>

        <g className={styles.eyesOpen}>
          <ellipse cx="43" cy="58" rx="8" ry="9.5" />
          <ellipse cx="77" cy="58" rx="8" ry="9.5" />
          <g className={styles.pupils}>
            <circle cx="43" cy="59" r="3.4" />
            <circle cx="77" cy="59" r="3.4" />
          </g>
          <path className={styles.blink} d="M35 58 Q43 51 51 58" />
          <path className={styles.blink} d="M69 58 Q77 51 85 58" />
        </g>

        <path className={styles.mouth} d="M52 80 Q60 86 68 80" />
        <circle className={styles.statusDot} cx="60" cy="96" r="2.2" />
      </svg>
      <span className={styles.stateLabel}>{label}</span>
    </div>
  )
}
