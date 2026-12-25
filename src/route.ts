// The app has four addresses (/, /p/<code>, /designs, /reset), so a router library would be overkill.
import { useSyncExternalStore } from 'react'

const now = () => location.pathname + location.search + location.hash
const subscribe = (f: () => void) => {
  addEventListener('popstate', f)
  addEventListener('hashchange', f)
  return () => { removeEventListener('popstate', f); removeEventListener('hashchange', f) }
}

export function go(to: string) {
  if (to !== now()) history.pushState(null, '', to)
  dispatchEvent(new PopStateEvent('popstate'))
}

export function useRoute() {
  useSyncExternalStore(subscribe, now)
  return { path: location.pathname, search: location.search, hash: location.hash }
}
