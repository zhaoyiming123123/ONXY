interface SwitchProps {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: (next: boolean) => void
}

export function Switch({ checked, disabled, label, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={['switch', checked ? 'switchOn' : ''].join(' ')}
      onClick={() => onChange(!checked)}
    >
      <span className="switchThumb" aria-hidden="true" />
    </button>
  )
}
