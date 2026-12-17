import { afterEach, beforeAll, describe, expect, jest, mock, test } from 'bun:test'
import { JSDOM } from 'jsdom'
import { act, type ReactNode } from 'react'
import type { Root, createRoot as CreateRoot } from 'react-dom/client'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import panels from '../../../i18n/locales/en/panels.json'
import type { ChubAccountStatus } from '../../../api/characters'
import { ApiError } from '../../../api/client'

let createRoot: typeof CreateRoot
let ChubApiKeyField: (props: { disabled?: boolean }) => ReactNode

const dom = new JSDOM('<!doctype html><html lang="en"><body></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
})
const domWindow = dom.window as unknown as Window & typeof globalThis

Object.assign(globalThis, {
  window: domWindow,
  document: domWindow.document,
  HTMLElement: domWindow.HTMLElement,
  HTMLInputElement: domWindow.HTMLInputElement,
  Element: domWindow.Element,
  Node: domWindow.Node,
  Event: domWindow.Event,
  MouseEvent: domWindow.MouseEvent,
  KeyboardEvent: domWindow.KeyboardEvent,
})
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: domWindow.navigator })
;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const getChubAccount = jest.fn<() => Promise<ChubAccountStatus>>()
const saveChubApiKey = jest.fn<(apiKey: string) => Promise<ChubAccountStatus>>()
const removeChubApiKey = jest.fn<() => Promise<ChubAccountStatus>>()

mock.module('@/api/characters', () => ({
  charactersApi: { getChubAccount, saveChubApiKey, removeChubApiKey },
}))

const englishI18n = createInstance()
const mountedRoots: Root[] = []

async function settle() {
  await act(async () => {
    await new Promise<void>((resolve) => domWindow.setTimeout(resolve, 0))
  })
}

async function mount() {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  mountedRoots.push(root)
  await act(async () => {
    root.render(<I18nextProvider i18n={englishI18n}><ChubApiKeyField /></I18nextProvider>)
  })
  await settle()
  return host
}

function button(host: HTMLElement, text: string) {
  const found = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === text)
  if (!found) throw new Error(`No button "${text}"`)
  return found
}

async function click(element: HTMLElement) {
  await act(async () => {
    element.dispatchEvent(new domWindow.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await settle()
}

async function typeInto(input: HTMLInputElement, value: string) {
  await act(async () => {
    const descriptor = Object.getOwnPropertyDescriptor(domWindow.HTMLInputElement.prototype, 'value')
    descriptor?.set?.call(input, value)
    input.dispatchEvent(new domWindow.Event('input', { bubbles: true, cancelable: true }))
  })
}

beforeAll(async () => {
  await englishI18n.use(initReactI18next).init({
    resources: { en: { panels } },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  })
  ;({ createRoot } = await import('react-dom/client'))
  ;({ default: ChubApiKeyField } = await import('./ChubApiKeyField'))
})

afterEach(async () => {
  const roots = mountedRoots.splice(0)
  await act(async () => {
    for (const root of roots) root.unmount()
  })
  document.body.replaceChildren()
  getChubAccount.mockReset()
  saveChubApiKey.mockReset()
  removeChubApiKey.mockReset()
})

describe('ChubApiKeyField', () => {
  test('saves a key and shows the account it belongs to', async () => {
    getChubAccount.mockResolvedValue({ connected: false })
    saveChubApiKey.mockResolvedValue({ connected: true, username: 'author' })
    const host = await mount()
    const input = host.querySelector<HTMLInputElement>('#chub-api-key')!

    expect(input.type).toBe('password')
    await typeInto(input, '  chub-key  ')
    await click(button(host, 'Save key'))

    expect(saveChubApiKey).toHaveBeenCalledWith('chub-key')
    expect(host.textContent).toContain('Chub: signed in as author')
    expect(host.querySelector('#chub-api-key')).toBeNull()
  })

  test('Enter in the key field saves the key without submitting the surrounding form', async () => {
    getChubAccount.mockResolvedValue({ connected: false })
    saveChubApiKey.mockResolvedValue({ connected: true, username: 'author' })
    const host = await mount()
    const input = host.querySelector<HTMLInputElement>('#chub-api-key')!
    await typeInto(input, 'chub-key')

    const enter = new domWindow.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    await act(async () => { input.dispatchEvent(enter) })
    await settle()

    expect(enter.defaultPrevented).toBe(true)
    expect(saveChubApiKey).toHaveBeenCalledWith('chub-key')
  })

  test('shows why Chub rejected a key and keeps the field', async () => {
    getChubAccount.mockResolvedValue({ connected: false })
    saveChubApiKey.mockRejectedValue(new ApiError(400, 'Bad Request', { error: 'Chub did not accept this API key' }))
    const host = await mount()

    await typeInto(host.querySelector<HTMLInputElement>('#chub-api-key')!, 'bad-key')
    await click(button(host, 'Save key'))

    expect(host.textContent).toContain('Chub did not accept this API key')
    expect(host.querySelector('#chub-api-key')).not.toBeNull()
  })

  test('asks for a new key when the stored one stopped working', async () => {
    getChubAccount.mockResolvedValue({ connected: false, invalid: true })
    const host = await mount()

    expect(host.textContent).toContain('Chub no longer accepts the saved key')
  })

  test('removes a stored key', async () => {
    getChubAccount.mockResolvedValue({ connected: true, username: 'author' })
    removeChubApiKey.mockResolvedValue({ connected: false })
    const host = await mount()

    await click(button(host, 'Remove key'))

    expect(removeChubApiKey).toHaveBeenCalled()
    expect(host.querySelector('#chub-api-key')).not.toBeNull()
  })
})
