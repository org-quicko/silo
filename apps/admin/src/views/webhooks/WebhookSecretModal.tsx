import { Check, Copy, KeyRound } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/buttons/Button'
import { Modal } from '../../components/modal/Modal'
import { ModalActions } from '../../components/modal/ModalActions'
import { ModalBody } from '../../components/modal/ModalBody'
import { ModalCopy } from '../../components/modal/ModalCopy'
import { ModalHeader } from '../../components/modal/ModalHeader'
import { ModalIcon } from '../../components/modal/ModalIcon'
import styles from './Webhooks.module.css'

/**
 * One-time signing secret modal revealed immediately after creation or rotation.
 */
export function WebhookSecretModal({
  title,
  webhookName,
  secret,
  onClose,
}: {
  title: string
  webhookName: string
  secret: string
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard may be restricted in headless/private contexts; text remains selectable.
    }
  }

  return (
    <Modal onClose={onClose}>
      <ModalHeader>
        <ModalIcon tone="accent">
          <KeyRound size={20} />
        </ModalIcon>
        <ModalCopy>
          <h3>{title}</h3>
          <ModalBody>
            Copy this HMAC signing secret for <b>{webhookName}</b> now. For security, silo will not
            display the plaintext secret again.
          </ModalBody>
        </ModalCopy>
      </ModalHeader>

      <div className={styles.secretBox}>
        <span>{secret}</span>
        <Button type="button" variant="secondary" size="sm" onClick={copy}>
          {copied ? (
            <>
              <Check size={13} /> Copied
            </>
          ) : (
            <>
              <Copy size={13} /> Copy
            </>
          )}
        </Button>
      </div>

      <ModalActions>
        <Button type="button" variant="primary" onClick={onClose}>
          Done
        </Button>
      </ModalActions>
    </Modal>
  )
}
