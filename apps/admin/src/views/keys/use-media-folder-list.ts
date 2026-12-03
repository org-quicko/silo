import { useEffect, useState } from 'react'
import { api } from '../../api/silo-api'

/**
 * Every folder in the media library, offered as suggestions by the key form's
 * folder rows (D117).
 *
 * Suggestions, not a closed list: a folder claim names a path, and a path the
 * library does not hold yet is still a claim an operator may want to hand out
 * before anything is filed there. Reading the list needs no claim (D58), and a
 * failure leaves it empty — the field still takes a typed path.
 */
export function useMediaFolderList(url: string, apiKey: string): string[] {
  const [folders, setFolders] = useState<string[]>([])

  useEffect(() => {
    let live = true
    api.media
      .listFolders(url, apiKey)
      .then((list) => {
        if (live) setFolders(list)
      })
      .catch(() => {
        if (live) setFolders([])
      })
    return () => {
      live = false
    }
  }, [url, apiKey])

  return folders
}
