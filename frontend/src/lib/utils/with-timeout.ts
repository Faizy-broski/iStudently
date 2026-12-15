/**
 * Runs a load with a time limit and one retry. The sidebar selectors stayed on «Loading...» for good
 * when a request never settled (e.g. while the session was being re-validated; test report issue 21).
 * After the last try it rejects, so the caller's `finally` clears its loading state.
 */
export async function withTimeout<T>(load: () => Promise<T>, ms = 15000, retries = 1): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        load(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("TIMEOUT")), ms)
        }),
      ])
    } catch (e) {
      if (attempt >= retries) throw e
      await new Promise((r) => setTimeout(r, 1500))
    } finally {
      if (timer) clearTimeout(timer)
    }
  }
}
