/** Signs out and drops the app's cached data from this browser. */
export async function signOutAndClear(signOut: () => Promise<unknown>): Promise<void> {
  await signOut().catch(() => undefined)
  const drop = (storage: Storage) => {
    const keys: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key && (key.startsWith('frovo_') || key.startsWith('sb-'))) keys.push(key)
    }
    keys.forEach((key) => storage.removeItem(key))
  }
  drop(localStorage)
  drop(sessionStorage)
}
