import { useEffect, useState } from 'react'

const key = 'hnb_theme'
const themes = ['system', 'light', 'dark']

function preference() {
  try {
    const saved = localStorage.getItem(key)
    if (themes.includes(saved)) return saved
  } catch {}
  return 'system'
}

export default function ThemePicker() {
  const [choice, setChoice] = useState(preference)

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      const system = media.matches ? 'dark' : 'light'
      document.documentElement.dataset.theme = choice === 'system' ? system : choice
    }
    function sync(event) {
      if (event.key === key || event.key === null) setChoice(preference())
    }
    apply()
    media.addEventListener('change', apply)
    window.addEventListener('storage', sync)
    return () => {
      media.removeEventListener('change', apply)
      window.removeEventListener('storage', sync)
    }
  }, [choice])

  function change(event) {
    const value = event.target.value
    setChoice(value)
    try {
      if (value === 'system') localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    } catch {}
  }

  return (
    <label className="theme-picker" title={'Theme: ' + choice}>
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {choice === 'system' && <><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" /></>}
        {choice === 'dark' && <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z" />}
        {choice === 'light' && <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></>}
      </svg>
      <select aria-label="Theme" value={choice} onChange={change}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  )
}
