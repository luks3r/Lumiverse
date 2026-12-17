import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { charactersApi, type ChubAccountStatus } from '@/api/characters'
import { ApiError } from '@/api/client'
import styles from './ImportUrlModal.module.css'

const CHUB_ACCOUNT_URL = 'https://chub.ai/account'
const CHUB_TOKEN_COMMAND = 'copy(localStorage.URQL_TOKEN)'

interface ChubApiKeyFieldProps {
  disabled?: boolean
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && typeof err.body?.error === 'string') return err.body.error
  return fallback
}

/**
 * Optional Chub API key, so imports can reach the user's private cards.
 *
 * The key is checked by the server before it is stored and is never sent back
 * here; this only ever shows which account it belongs to.
 */
export default function ChubApiKeyField({ disabled = false }: ChubApiKeyFieldProps) {
  const { t } = useTranslation('panels')
  const [status, setStatus] = useState<ChubAccountStatus | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    charactersApi
      .getChubAccount()
      .then((result) => { if (!cancelled) setStatus(result) })
      .catch(() => { if (!cancelled) setStatus({ connected: false }) })
    return () => { cancelled = true }
  }, [])

  const save = async () => {
    const trimmed = apiKey.trim()
    if (!trimmed || saving) return
    setSaving(true)
    setError(null)
    try {
      setStatus(await charactersApi.saveChubApiKey(trimmed))
      setApiKey('')
    } catch (err) {
      setError(errorMessage(err, t('characterBrowser.chubApiKeySaveFailed')))
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      setStatus(await charactersApi.removeChubApiKey())
    } catch (err) {
      setError(errorMessage(err, t('characterBrowser.chubApiKeyRemoveFailed')))
    } finally {
      setSaving(false)
    }
  }

  if (!status) return null
  const busy = disabled || saving

  return (
    <div className={styles.chubKey}>
      {status.connected ? (
        <div className={styles.chubKeyRow}>
          <span className={styles.optionText}>
            {t('characterBrowser.chubApiKeyConnected', { username: status.username })}
          </span>
          <button type="button" className={styles.cancelBtn} onClick={remove} disabled={busy}>
            {t('characterBrowser.chubApiKeyRemove')}
          </button>
        </div>
      ) : (
        <>
          <label className={styles.optionText} htmlFor="chub-api-key">
            {t('characterBrowser.chubApiKeyLabel')}
            <span className={styles.optionHint}>
              {status.invalid ? t('characterBrowser.chubApiKeyInvalid') : t('characterBrowser.chubApiKeyHint')}
            </span>
          </label>
          {/* Chub has no page that issues a key for its catalogue API: the site
              sends the session token of the signed-in user as CH-API-KEY. */}
          <span className={styles.optionHint}>
            {t('characterBrowser.chubApiKeyHowTo', { command: CHUB_TOKEN_COMMAND })}{' '}
            <a href={CHUB_ACCOUNT_URL} target="_blank" rel="noopener noreferrer">
              {t('characterBrowser.chubApiKeyOpenChub')}
            </a>
          </span>
          <div className={styles.chubKeyRow}>
            <input
              id="chub-api-key"
              className={styles.chubKeyInput}
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              onKeyDown={(e) => {
                // The modal is one form; Enter here saves the key instead of
                // submitting the URL import.
                if (e.key !== 'Enter') return
                e.preventDefault()
                void save()
              }}
              disabled={busy}
            />
            <button type="button" className={styles.cancelBtn} onClick={save} disabled={busy || !apiKey.trim()}>
              {t('characterBrowser.chubApiKeySave')}
            </button>
          </div>
        </>
      )}
      {error && <div className={styles.error}>{error}</div>}
    </div>
  )
}
