import { useCallback, useEffect, useRef } from 'react'

/** What each step leaves in the browser's history. */
interface Place {
  form: string
  /** Kept apart from the same form on another page. */
  page: string
  step: string
  /** The step of the entry just before this one, in the same form. */
  from: string | null
  /** How many entries this form added below this one. */
  depth: number
}

const placeNow = () => history.state as Place | null

/** The form on screen. One at a time, so a remount can be told from a departure. */
let active: string | null = null

/**
 * Lets the browser's own Back button walk through the steps of one form. `path`
 * is how the current step is normally reached, or `null` while the form loads.
 * `show` puts a step on screen and must keep what was filled in.
 */
export function useSteps(form: string, path: string[] | null, show: (step: string) => void) {
  const latest = useRef({ path, show })
  const left = useRef(false)
  useEffect(() => {
    latest.current = { path, show }
  })
  const ready = path !== null

  useEffect(() => {
    if (!ready) return
    const page = location.hash
    const isHere = (place: Place | null) => place?.form === form && place.page === page
    active = form

    /** Someone who comes back to a half-filled form can still step backwards. */
    const lay = () => {
      latest.current.path?.forEach((step, depth, all) => {
        const place: Place = { form, page, step, from: all[depth - 1] ?? null, depth }
        if (depth === 0) history.replaceState(place, '')
        else history.pushState(place, '')
      })
    }

    const place = placeNow()
    const leftover = place?.page === page && place.form !== form && place.depth > 0
    const current = latest.current.path?.at(-1)
    // The form that was here before is still taking its own entries back.
    if (!leftover && !(isHere(place) && place?.step === current)) lay()

    const move = (event: PopStateEvent) => {
      const to = event.state as Place | null
      if (left.current || location.hash !== page) return
      if (to && isHere(to)) {
        latest.current.show(to.step)
        window.scrollTo(0, 0)
      } else if (to) lay()
    }
    window.addEventListener('popstate', move)
    return () => {
      window.removeEventListener('popstate', move)
      if (active === form) active = null
      setTimeout(() => {
        const rest = placeNow()
        if (active === form || !isHere(rest) || !rest || rest.depth === 0) return
        // Sent, or someone else took over: its steps should not be walked again.
        history.go(-rest.depth)
      })
    }
  }, [form, ready])

  /** Goes on to a step, or back to it when it is the one just before. */
  const to = useCallback(
    (step: string) => {
      const place = placeNow()
      if (place?.form === form && place.from === step) {
        history.back()
        return
      }
      const next: Place = {
        form,
        page: location.hash,
        step,
        from: place?.form === form ? place.step : null,
        depth: (place?.form === form ? place.depth : 0) + 1,
      }
      history.pushState(next, '')
      latest.current.show(step)
      window.scrollTo(0, 0)
    },
    [form],
  )

  /** Leaves for another page once the form was sent, without its steps left behind. */
  const leave = useCallback((hash: string) => {
    left.current = true
    const depth = placeNow()?.depth ?? 0
    const go = () => location.replace(hash)
    if (depth === 0) go()
    else {
      window.addEventListener('popstate', go, { once: true })
      history.go(-depth)
    }
  }, [])

  return { to, leave }
}
