import type { Filter } from '@silo/shared/filter'

export interface EntryQuery {
  limit?: number
  offset?: number
  sort?: string
  filter?: Filter
}
