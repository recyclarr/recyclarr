export type Service = "sonarr" | "radarr"

export const SERVICE_NAMES: Record<Service, string> = {
  sonarr: "Sonarr",
  radarr: "Radarr",
}

/**
 * Where an instance is defined. A `yaml` instance comes from a configuration file and is read-only
 * in the UI; an `app` instance was added in the UI and can be edited and deleted there.
 */
export type InstanceSource = "yaml" | "app"

/**
 * One Sonarr or Radarr server in the config. It has no API key: the server never returns secrets
 * (ADR-012).
 */
export type Instance = {
  name: string
  service: Service
  source: InstanceSource
  baseUrl: string
  deleteOldCustomFormats: boolean
  /** Major version from the last sync, such as "v5". Absent until a sync reports it. */
  version?: string
  /** Result of the last health check. Absent until a check reports it. */
  healthy?: boolean
  /** When the last sync ran, as display text. Absent before the first sync. */
  lastSync?: string
}

/** The fields a user writes when adding or editing. An absent `apiKey` keeps the stored key. */
export type InstanceChanges = Pick<
  Instance,
  "name" | "service" | "baseUrl" | "deleteOldCustomFormats"
> & { apiKey?: string }

/** An absent `apiKey` means the stored key of the instance named `instanceName`. */
export type ConnectionTarget = Pick<Instance, "service" | "baseUrl"> & {
  apiKey?: string
  instanceName?: string
}

/**
 * Where the Instances page reads and writes instances. Each failure rejects with an `Error`
 * whose message is a plain sentence the page shows to the user.
 */
export type InstancesBackend = {
  /** Every instance from every source, in one list. */
  load(): Promise<Instance[]>
  /** `originalName` is the name before an edit; it is absent when adding. */
  save(
    originalName: string | undefined,
    changes: InstanceChanges
  ): Promise<void>
  remove(name: string): Promise<void>
  testConnection(target: ConnectionTarget): Promise<{ version: string }>
}

export const SAMPLE_INSTANCES: Instance[] = [
  {
    name: "sonarr-main",
    service: "sonarr",
    source: "yaml",
    baseUrl: "http://sonarr:8989",
    deleteOldCustomFormats: false,
    version: "v4",
    healthy: true,
    lastSync: "5 minutes ago",
  },
  {
    name: "radarr-main",
    service: "radarr",
    source: "yaml",
    baseUrl: "http://radarr:7878",
    deleteOldCustomFormats: true,
    version: "v5",
    healthy: true,
    lastSync: "5 minutes ago",
  },
  {
    name: "radarr-4k",
    service: "radarr",
    source: "app",
    baseUrl: "http://radarr-4k:7878",
    deleteOldCustomFormats: false,
    version: "v5",
    healthy: false,
    lastSync: "2 days ago",
  },
]

const SAMPLE_VERSIONS: Record<Service, string> = { sonarr: "v4", radarr: "v5" }
const UNREACHABLE_URL = "http://radarr-4k:7878"
const SAMPLE_DELAY_MS = 600

function afterDelay<T>(value: () => T): Promise<T> {
  return new Promise((resolve, reject) =>
    setTimeout(() => {
      try {
        resolve(value())
      } catch (error) {
        reject(error)
      }
    }, SAMPLE_DELAY_MS)
  )
}

/**
 * Sample data that acts like a slow server, until the server has an instance API. Every action
 * succeeds after a short delay, except a connection test against radarr-4k, which is
 * unreachable. Pass `overrides` to simulate other server results. Replace this with the
 * generated API client and Storybook mock handlers when the server exposes instances.
 */
export function createSampleBackend(
  overrides: Partial<InstancesBackend> = {},
  instances: Instance[] = SAMPLE_INSTANCES
): InstancesBackend {
  return {
    load: () => afterDelay(() => instances),
    save: () => afterDelay(() => undefined),
    remove: () => afterDelay(() => undefined),
    testConnection: (target) =>
      afterDelay(() => {
        if (target.baseUrl.replace(/\/+$/, "") === UNREACHABLE_URL) {
          throw new Error("Connection refused.")
        }
        return { version: SAMPLE_VERSIONS[target.service] }
      }),
    ...overrides,
  }
}
