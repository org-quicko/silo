import type { Silo } from '@org-quicko/silo-client'
import { AuditApi } from './clients/audit-api'
import { TrashApi } from './clients/trash-api'
import { CollectionsApi } from './clients/collections-api'
import { EntriesApi } from './clients/entries-api'
import { KeysApi } from './clients/keys-api'
import { LogsApi } from './clients/logs-api'
import { MediaApi } from './clients/media-api'
import { PluginsApi } from './clients/plugins-api'
import { PreparedTransferApi } from './clients/prepared-transfer-api'
import { ProjectsApi } from './clients/projects-api'
import { SearchApi } from './clients/search-api'
import { SessionApi } from './clients/session-api'
import { TransferApi } from './clients/transfer-api'
import { VariablesApi } from './clients/variables-api'
import { HttpTransport } from './transport/http-transport'
import { SettingsApi } from './clients/settings-api'
import { WebhooksApi } from './clients/webhooks-api'

/**
 * The typed client for the silo REST API (§8), grouped by what each call acts
 * on: `api.entries.create(...)`, `api.media.upload(...)`.
 *
 * Every client shares one `HttpTransport`, so the bearer header, the error
 * shape and the 401 redirect are stated once. `url` and `key` stay per-call
 * because the admin UI talks to several servers.
 */
export class SiloApi {
  private readonly transport = new HttpTransport()

  readonly session = new SessionApi(this.transport)
  readonly projects = new ProjectsApi(this.transport)
  readonly collections = new CollectionsApi(this.transport)
  readonly entries = new EntriesApi(this.transport)
  readonly search = new SearchApi(this.transport)
  readonly keys = new KeysApi(this.transport)
  readonly media = new MediaApi(this.transport)
  readonly transfer = new TransferApi(this.transport)
  readonly preparedTransfers = new PreparedTransferApi(this.transport)
  readonly plugins = new PluginsApi(this.transport)
  readonly audit = new AuditApi(this.transport)
  /** The server's recent log, followed live (D118). */
  readonly logs = new LogsApi(this.transport)
  /** What a delete left behind, and the two ways out of it (D113). */
  readonly trash = new TrashApi(this.transport)
  readonly settings = new SettingsApi(this.transport)
  readonly variables = new VariablesApi(this.transport)
  readonly webhooks = new WebhooksApi(this.transport)

  /** Creates a typed @org-quicko/silo-client instance pointed at the given server. */
  silo(url: string, key?: string): Silo {
    return this.transport.silo(url, key)
  }

  /** A stored key can be revoked out from under an open session; a 401 on any
   *  authenticated call routes the app back to the welcome gate. */
  setUnauthorizedHandler(handler: (() => void) | null, sessionKey: string | null = null): void {
    this.transport.setUnauthorizedHandler(handler, sessionKey)
  }
}

export const api = new SiloApi()
