import { JsonPath } from '@silo/shared/json-path'
import { DEFAULT_LIST_QUERY, type ListQuery } from './list-query'
import type { EnvSettingsSection, ProjectSettingsSection, Route, ServerSettingsSection } from './route'
import type { ScopeRef } from '../api/types/scope-ref'

/**
 * Sort keys became paths in D29, and this one lives in the URL — so a link
 * bookmarked or shared before the change carries `$updated_at`, which the API
 * now rejects. The server breaks cleanly and offers no compatibility parsing;
 * mapping the old spelling here costs nothing, touches no contract, and keeps
 * those links working.
 */
function adoptLegacySort(sort: string): string {
  const desc = sort.startsWith('-')
  const key = desc ? sort.slice(1) : sort
  if (key.startsWith('$.')) return sort
  const path = key.startsWith('$') ? `$.${key.slice(1)}` : JsonPath.dataField(key)
  return (desc ? '-' : '') + path
}

/**
 * URL grammar. Settings pages nest under the resource they configure, using
 * the same scope prefix as the workspace routes and the HTTP API
 * (`/api/projects/{project}/environments/{env}/…`), with `settings` as the
 * tail — so a workspace URL becomes its settings URL by swapping that tail:
 *
 *   /servers/:sid/settings/{keys,keys/new,webhooks,webhooks/new,transfer,connection,appearance,media-storage,configuration,logs,ai-assistants}
 *   /servers/:sid/settings/webhooks/:id
 *   /servers/:sid/settings/plugins[/:name]
 *   /servers/:sid/projects/:project/settings/{general,environments}
 *   /servers/:sid/projects/:project/environments/:env/settings/{general,variables,transfer}
 *
 * Every page therefore has exactly one canonical URL: server-level pages take
 * no scope prefix, because a key or a connection belongs to the instance and
 * not to any one project.
 */
export class Routes {
  // ---- builders ----

  static servers(): string {
    return '/servers'
  }

  static serverSettings(serverId: string, section: ServerSettingsSection): string {
    const base = `/servers/${encodeURIComponent(serverId)}/settings`
    if (section === 'key-new') return `${base}/keys/new`
    // A bare `key-edit` names no key, so it can only mean the list it hangs
    // off; `Routes.key` is how one is addressed.
    if (section === 'key-edit') return `${base}/keys`
    if (section === 'webhook-new') return `${base}/webhooks/new`
    if (section === 'webhook-detail') return `${base}/webhooks`
    // A bare `plugin` names no plugin, so it can only mean the index it hangs
    // off; `Routes.plugin` is how one is addressed.
    if (section === 'plugin') return `${base}/plugins`
    return `${base}/${section}`
  }

  /** One key's edit page: its label and its claims (D63). */
  static key(serverId: string, id: string): string {
    return `${Routes.serverSettings(serverId, 'keys')}/${encodeURIComponent(id)}`
  }

  /** Webhooks list with optional scope filter query parameters. */
  static webhooks(
    serverId: string,
    scope?: { project?: string; env?: string; collection?: string },
  ): string {
    const base = Routes.serverSettings(serverId, 'webhooks')
    const params = new URLSearchParams()
    if (scope?.project) params.set('project', scope.project)
    if (scope?.env) params.set('env', scope.env)
    if (scope?.collection) params.set('collection', scope.collection)
    const qs = params.toString()
    return qs ? `${base}?${qs}` : base
  }

  /** New webhook page with optional scope prefill query parameters. */
  static webhookNew(
    serverId: string,
    scope?: { project?: string; env?: string; collection?: string },
  ): string {
    const base = Routes.serverSettings(serverId, 'webhook-new')
    const params = new URLSearchParams()
    if (scope?.project) params.set('project', scope.project)
    if (scope?.env) params.set('env', scope.env)
    if (scope?.collection) params.set('collection', scope.collection)
    const qs = params.toString()
    return qs ? `${base}?${qs}` : base
  }

  /** One webhook's detail page (settings, deliveries, signing & test). */
  static webhook(serverId: string, id: string): string {
    return `${Routes.serverSettings(serverId, 'webhooks')}/${encodeURIComponent(id)}`
  }

  /** One plugin's page: its grant, its config, and what has been done to it. */
  static plugin(serverId: string, name: string): string {
    return `${Routes.serverSettings(serverId, 'plugins')}/${encodeURIComponent(name)}`
  }

  static projectSettings(serverId: string, project: string, section: ProjectSettingsSection): string {
    return `/servers/${encodeURIComponent(serverId)}/projects/${encodeURIComponent(project)}/settings/${section}`
  }

  static envSettings(
    serverId: string,
    project: string,
    env: string,
    section: EnvSettingsSection,
  ): string {
    return `${Routes.workspace(serverId, project, env)}/settings/${section}`
  }

  // Scoped Workspace Routes
  static workspace(serverId: string, project: string, env: string): string {
    return `/servers/${encodeURIComponent(serverId)}/projects/${encodeURIComponent(project)}/environments/${encodeURIComponent(env)}`
  }

  static collections(serverId: string, project: string, env: string): string {
    return `${Routes.workspace(serverId, project, env)}/collections`
  }

  static entries(serverId: string, project: string, env: string, name: string, query: ListQuery = DEFAULT_LIST_QUERY): string {
    return Routes.collection(serverId, project, env, name) + Routes.encodeQuery(query)
  }

  static entry(serverId: string, project: string, env: string, name: string, id: string): string {
    return `${Routes.collection(serverId, project, env, name)}/entries/${encodeURIComponent(id)}`
  }

  static newEntry(serverId: string, project: string, env: string, name: string): string {
    return `${Routes.collection(serverId, project, env, name)}/entries/new`
  }

  /** `null` name = the create-a-collection form, which has no collection yet. */
  static schema(serverId: string, project: string, env: string, name: string | null): string {
    return name
      ? `${Routes.collection(serverId, project, env, name)}/schema`
      : `${Routes.workspace(serverId, project, env)}/schema/new`
  }

  /**
   * `q` carries a search into the library; `folder` opens at that directory.
   * Instance-global catalog, so it lives at `/servers/:sid/media[/:folder*]`.
   */
  static media(serverId: string, q?: string, folder?: string): string {
    const base = `/servers/${encodeURIComponent(serverId)}/media`
    const folderPath = folder
      ? folder.split('/').filter(Boolean).map(encodeURIComponent).join('/')
      : ''
    const fullBase = folderPath ? `${base}/${folderPath}` : base
    return q ? `${fullBase}?q=${encodeURIComponent(q)}` : fullBase
  }

  /** The trash, instance-global like the media library and filtered in the
   *  page rather than addressed per scope (D113). */
  static trash(serverId: string): string {
    return `/servers/${encodeURIComponent(serverId)}/trash`
  }

  // ---- parsing ----

  /** `null` for anything unrecognised (including `/`); the caller redirects. */
  static parse(location: string): Route | null {
    const [pathname, search = ''] = location.split('?')
    const segs = Routes.decodeSegments(pathname)
    if (!segs) return null

    if (segs.length === 1 && segs[0] === 'servers') return { view: 'servers' }
    if (segs[0] !== 'servers' || segs.length < 3) return null

    const serverId = segs[1]
    if (segs[2] === 'media') {
      const folderSegs = segs.slice(3)
      const folderFromPath = folderSegs.length > 0 ? '/' + folderSegs.join('/') : ''
      const searchParams = new URLSearchParams(search)
      const folder = folderFromPath || searchParams.get('folder') || ''
      const q = searchParams.get('q') || ''
      return { view: 'media', serverId, folder, q }
    }
    if (segs[2] === 'trash' && segs.length === 3) return { view: 'trash', serverId }
    if (segs[2] === 'settings') return Routes.parseServerSettings(serverId, segs, search)
    if (segs[2] !== 'projects' || segs.length < 4) return null

    const project = segs[3]
    if (segs[4] === 'settings') return Routes.parseProjectSettings(serverId, project, segs[5])
    if (segs[4] !== 'environments' || segs.length < 6) return null

    const env = segs[5]
    // Checked before the workspace tail: /…/environments/:env/settings/:x is
    // the settings shell, not a collection called "settings".
    if (segs[6] === 'settings') return Routes.parseEnvSettings(serverId, project, env, segs[7])

    return Routes.parseWorkspace(serverId, project, env, segs.slice(6), search)
  }

  /**
   * Pre-restructure URLs, mapped onto their replacement so old links and
   * bookmarks keep working. Runs before `parse`, which knows nothing about
   * them. `scopeFor` supplies the project/env the flat URLs never carried;
   * with none remembered there is nothing to guess from, so those land at the
   * gate, which is where a scope gets chosen.
   */
  static legacy(location: string, scopeFor: (serverId: string) => ScopeRef | null): string | null {
    const segs = Routes.decodeSegments(location.split('?')[0])
    if (!segs || segs[0] !== 'servers' || segs.length < 3) return null
    const serverId = segs[1]

    // Pre-instance-global media URLs: /servers/:id/projects/:project/environments/:env/media[/:folder*]
    if (segs[2] === 'projects' && segs.length >= 7 && segs[4] === 'environments' && segs[6] === 'media') {
      const folderSegs = segs.slice(7)
      const folderPath = folderSegs.length > 0 ? '/' + folderSegs.map(encodeURIComponent).join('/') : ''
      const base = `/servers/${encodeURIComponent(serverId)}/media${folderPath}`
      const search = location.split('?')[1]
      return search ? `${base}?${search}` : base
    }

    // `/servers/:id/status` predates the settings tree entirely.
    if (segs[2] === 'status') return Routes.serverSettings(serverId, 'connection')
    if (segs[2] !== 'settings') return null

    const section = segs[3]
    // "General" was the appearance page; it is server-level rather than project-scoped.
    if (section === 'general') return Routes.serverSettings(serverId, 'appearance')
    // A bare `/settings` never named a scope, and the project index needs none.
    if (section === undefined) return Routes.serverSettings(serverId, 'projects')
    if (section !== 'environments' && section !== 'envs') return null

    // This one did name an environment list, but only for whichever project the
    // old flat page happened to have selected. With nothing remembered there is
    // nothing to guess from, so it lands at the gate, where a scope is chosen.
    const scope = scopeFor(serverId)
    if (!scope) return Routes.servers()
    return Routes.projectSettings(serverId, scope.project, 'environments')
  }

  /**
   * Resolves a URL once, applying any legacy rewrite before parsing so both
   * bootstrap and the first render agree on the destination route.
   */
  static resolve(
    location: string,
    scopeFor: (serverId: string) => ScopeRef | null,
  ): { route: Route | null; legacy: string | null } {
    const legacy = Routes.legacy(location, scopeFor)
    return { route: Routes.parse(legacy ?? location), legacy }
  }

  // ---- internals ----

  private static decodeSegments(pathname: string): string[] | null {
    try {
      return pathname.split('/').filter(Boolean).map(decodeURIComponent)
    } catch {
      return null
    }
  }

  private static parseServerSettings(
    serverId: string,
    segs: string[],
    search: string,
  ): Route | null {
    const section = segs[3]
    if (section === 'keys') {
      if (segs[4] === 'new') return { view: 'server-settings', serverId, section: 'key-new' }
      if (segs[4]) {
        return { view: 'server-settings', serverId, section: 'key-edit', keyId: segs[4] }
      }
      return { view: 'server-settings', serverId, section: 'keys' }
    }
    if (section === 'webhooks') {
      const params = new URLSearchParams(search)
      const project = params.get('project') || undefined
      const env = params.get('env') || undefined
      const collection = params.get('collection') || undefined
      if (segs[4] === 'new') {
        return {
          view: 'server-settings',
          serverId,
          section: 'webhook-new',
          ...(project ? { project } : {}),
          ...(env ? { env } : {}),
          ...(collection ? { collection } : {}),
        }
      }
      if (segs[4]) {
        return { view: 'server-settings', serverId, section: 'webhook-detail', webhookId: segs[4] }
      }
      return {
        view: 'server-settings',
        serverId,
        section: 'webhooks',
        ...(project ? { project } : {}),
        ...(env ? { env } : {}),
        ...(collection ? { collection } : {}),
      }
    }
    if (section === 'plugins') {
      return segs[4]
        ? { view: 'server-settings', serverId, section: 'plugin', plugin: segs[4] }
        : { view: 'server-settings', serverId, section: 'plugins' }
    }
    if (
      section === 'projects' ||
      section === 'transfer' ||
      section === 'connection' ||
      section === 'appearance' ||
      section === 'media-storage' ||
      section === 'configuration' ||
      section === 'logs' ||
      section === 'ai-assistants'
    ) {
      return { view: 'server-settings', serverId, section }
    }
    return null
  }

  private static parseProjectSettings(serverId: string, project: string, section?: string): Route | null {
    if (section === 'general' || section === 'environments') {
      return { view: 'project-settings', serverId, project, section }
    }
    return null
  }

  private static parseEnvSettings(
    serverId: string,
    project: string,
    env: string,
    section?: string,
  ): Route | null {
    if (section === 'general' || section === 'variables' || section === 'transfer') {
      return { view: 'env-settings', serverId, project, env, section }
    }
    return null
  }

  private static parseWorkspace(
    serverId: string,
    project: string,
    env: string,
    rest: string[],
    search: string,
  ): Route | null {
    if (rest.length === 0 || (rest.length === 1 && rest[0] === 'collections')) {
      return { view: 'collections', serverId, project, env }
    }

    if (rest[0] === 'schema') {
      return rest.length === 2 && rest[1] === 'new'
        ? { view: 'schema', serverId, project, env, collection: null }
        : null
    }
    if (rest[0] !== 'collections') return null

    const collection = rest[1]
    if (rest.length === 2) {
      return { view: 'entries', serverId, project, env, collection, query: Routes.decodeQuery(search) }
    }
    if (rest.length === 3 && rest[2] === 'schema') {
      return { view: 'schema', serverId, project, env, collection }
    }
    if (rest.length === 4 && rest[2] === 'entries') {
      return { view: 'entry', serverId, project, env, collection, entryId: rest[3] === 'new' ? null : rest[3] }
    }
    return null
  }

  private static collection(serverId: string, project: string, env: string, name: string): string {
    return `${Routes.collections(serverId, project, env)}/${encodeURIComponent(name)}`
  }

  /**
   * Only non-default params are written, so the common URL stays clean. An
   * absent `sort` is the default *by absence* — writing one out would pin the
   * view to a date order that a search could never override.
   */
  private static encodeQuery(query: ListQuery): string {
    const params = new URLSearchParams()
    if (query.q) params.set('q', query.q)
    if (query.sort) params.set('sort', (query.desc ? '-' : '') + query.sort)
    if (query.filter) params.set('filter', query.filter)
    if (query.page > 1) params.set('page', String(query.page))
    if (query.cols) params.set('cols', query.cols)
    const encoded = params.toString()
    return encoded ? `?${encoded}` : ''
  }

  private static decodeQuery(search: string): ListQuery {
    const params = new URLSearchParams(search)
    const raw = params.get('sort')
    const sort = raw ? adoptLegacySort(raw) : null
    const desc = sort ? sort.startsWith('-') : DEFAULT_LIST_QUERY.desc
    const page = Number.parseInt(params.get('page') || '1', 10)
    return {
      q: params.get('q') || '',
      sort: sort ? (desc ? sort.slice(1) : sort) : null,
      desc,
      page: Number.isFinite(page) && page > 0 ? page : 1,
      filter: params.get('filter'),
      cols: params.get('cols'),
    }
  }
}
