const navigation = performance.getEntriesByType('navigation')[0]
export const entering = !navigation || navigation.type === 'navigate'
const key = 'oblivion.currentView'

function readView() {
  try {
    if (!entering) return JSON.parse(sessionStorage.getItem(key))
    sessionStorage.removeItem(key)
  } catch {
    return null
  }
}

export const previous = readView()

export function remember(view) {
  try {
    if (view) sessionStorage.setItem(key, JSON.stringify(view))
    else sessionStorage.removeItem(key)
  } catch {
    // Storage may be unavailable in private browsing.
  }
}
history.scrollRestoration = 'manual'
