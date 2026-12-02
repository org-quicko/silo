import type { WebhookScopeFilter } from '@silo/shared/webhook-scope-filter'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '../../components/buttons/Button'
import styles from './Webhooks.module.css'

/**
 * Editable list of optional project / env / collection scope filters.
 */
export function WebhookScopePicker({
  scopes,
  projects,
  environments,
  disabled,
  onChange,
}: {
  scopes: WebhookScopeFilter[]
  projects: string[]
  environments: string[]
  disabled?: boolean
  onChange: (next: WebhookScopeFilter[]) => void
}) {
  const updateAt = (index: number, patch: Partial<WebhookScopeFilter>) => {
    const next = scopes.map((item, idx) => {
      if (idx !== index) return item
      return {
        project: patch.project !== undefined ? patch.project : item.project,
        env: patch.env !== undefined ? patch.env : item.env,
        collection: patch.collection !== undefined ? patch.collection : item.collection,
      }
    })
    onChange(next)
  }

  const removeAt = (index: number) => {
    onChange(scopes.filter((_, idx) => idx !== index))
  }

  const addScope = () => {
    onChange([...scopes, { project: '*', env: '*', collection: '*' }])
  }

  return (
    <div>
      {scopes.length === 0 ? (
        <p className={styles.sectionHint}>
          Empty list matches all projects, environments, and collections (supports glob `*` prefixes
          such as `app-*`).
        </p>
      ) : (
        <div className={styles.scopeList}>
          {scopes.map((scope, index) => (
            <div key={index} className={styles.scopeRow}>
              <input
                type="text"
                className={styles.input}
                list="webhook-projects-list"
                disabled={disabled}
                placeholder="Project (* for any)"
                value={scope.project === '*' ? '' : scope.project}
                onChange={(e) => updateAt(index, { project: e.target.value.trim() || '*' })}
              />
              <input
                type="text"
                className={styles.input}
                list="webhook-envs-list"
                disabled={disabled}
                placeholder="Environment (* for any)"
                value={scope.env === '*' ? '' : scope.env}
                onChange={(e) => updateAt(index, { env: e.target.value.trim() || '*' })}
              />
              <input
                type="text"
                className={styles.input}
                disabled={disabled}
                placeholder="Collection (* for any)"
                value={scope.collection === '*' ? '' : scope.collection}
                onChange={(e) =>
                  updateAt(index, { collection: e.target.value.trim() || '*' })
                }
              />
              <Button
                type="button"
                variant="dangerGhost"
                size="sm"
                disabled={disabled}
                onClick={() => removeAt(index)}
                title="Remove scope filter"
              >
                <Trash2 size={14} />
              </Button>
            </div>
          ))}
        </div>
      )}

      <datalist id="webhook-projects-list">
        {projects.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <datalist id="webhook-envs-list">
        {environments.map((env) => (
          <option key={env} value={env} />
        ))}
      </datalist>

      {!disabled && (
        <Button type="button" variant="secondary" size="sm" onClick={addScope}>
          <Plus size={13} /> Add scope filter
        </Button>
      )}
    </div>
  )
}
