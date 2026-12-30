import { FIELDS } from '../fields.js'

/** La ficha de prueba que viene dentro de la extensión, con datos inventados. */
export const PRACTICE = chrome.runtime.getURL('demo/ficha.html')

/** Pestaña que se está viendo, si la extensión tiene permiso sobre ella. */
async function currentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  // Sin el permiso "tabs", `url` solo viene en los sitios de host_permissions.
  return tab?.url && tab.status === 'complete' ? tab : null
}

async function call(method, ...args) {
  const tab = await currentTab()
  if (!tab) return null
  const target = { tabId: tab.id }
  try {
    if (tab.url.startsWith(PRACTICE))
      return await chrome.runtime.sendMessage({ practiceTab: tab.id, method, args })
    await chrome.scripting.executeScript({ target, files: ['page/catalog.js', 'page/ficha.js'] })
    const [{ result }] = await chrome.scripting.executeScript({
      target,
      func: (name, params) => globalThis.fichaVoz[name](...params),
      args: [method, args],
    })
    return result
  } catch {
    return null // La pestaña se cerró o cambió de página a mitad de camino.
  }
}

export const readPage = (written) => call('read', FIELDS, written)
export const fillPage = (texts, written, patient, added) =>
  call('fill', FIELDS, texts, written, patient, added)
export const readTexts = (patient) => call('readTexts', FIELDS, patient)
export const readErased = (written, patient) => call('readErased', FIELDS, written, patient)
/** Todo lo que ya dice la consulta abierta, por campo. */
export const readChart = (patient) => call('readChart', FIELDS, patient)
export const diagnosePage = () => call('diagnose', FIELDS)
