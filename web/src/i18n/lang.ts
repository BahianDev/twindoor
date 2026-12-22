export type Lang = 'pt' | 'en'

const KEY = 'caucao-clara:lang'

/** A saved choice wins; otherwise Portuguese browsers get Portuguese, all others English. */
export function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'pt' || saved === 'en') return saved
  } catch {
    // Storage blocked: fall through to the browser language.
  }
  return navigator.language.toLowerCase().startsWith('pt') ? 'pt' : 'en'
}

export function rememberLang(lang: Lang): void {
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    // The choice simply lasts for this visit.
  }
}
