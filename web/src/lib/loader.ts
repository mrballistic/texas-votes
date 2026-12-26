export class LoadError extends Error {
  constructor(
    readonly url: string,
    options?: ErrorOptions,
  ) {
    super(`Could not load ${url}`, options)
    this.name = 'LoadError'
  }
}

export interface Loader {
  get<T>(url: string): Promise<T>
}

interface Options {
  fetcher?: (url: string) => Promise<Response>
  max?: number
}

/** Fetch JSON once per URL, keeping the most recently used files in memory. */
export function createLoader({ fetcher = (url) => fetch(url), max = 60 }: Options = {}): Loader {
  const files = new Map<string, Promise<unknown>>()

  async function load(url: string): Promise<unknown> {
    try {
      const response = await fetcher(url)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return (await response.json()) as unknown
    } catch (cause) {
      files.delete(url)
      throw new LoadError(url, { cause })
    }
  }

  return {
    get<T>(url: string): Promise<T> {
      const file = files.get(url) ?? load(url)
      files.delete(url)
      files.set(url, file)
      const oldest = files.keys().next().value
      if (files.size > max && oldest !== undefined) files.delete(oldest)
      return file as Promise<T>
    },
  }
}
