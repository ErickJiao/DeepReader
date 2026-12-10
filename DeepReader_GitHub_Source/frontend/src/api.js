
const API_BASE_URL = import.meta.env?.VITE_DESKTOP_BUILD === 'true' ? window.location.origin : (import.meta.env?.VITE_API_BASE_URL || 'http://127.0.0.1:8000')

// Lightweight desktop receives an ephemeral token in the URL fragment (never sent in HTTP).
// The Electron shell continues adding its own authorization header at the network layer.
const lightSession = (() => {
  if (import.meta.env?.VITE_LIGHTWEIGHT_BUILD !== 'true') return ''
  const token = new URLSearchParams(window.location.hash.slice(1)).get('dr-session')
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    sessionStorage.setItem('dr-desktop-session', token)
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }
  return sessionStorage.getItem('dr-desktop-session') || ''
})()
export const isLightweight = import.meta.env?.VITE_LIGHTWEIGHT_BUILD === 'true'
export const desktopHeaders = () => lightSession ? {'X-DeepReader-Token': lightSession} : {}

async function responseJSON(response) {
  let data
  try { data = await response.json() } catch (err) {
    if (err.name === 'AbortError') throw err
    const error = new Error(response.ok ? 'Invalid response from backend. Please retry.' : `Backend request failed (HTTP ${response.status}).`)
    error.status = response.status
    throw error
  }
  if (!response.ok) {
    const error = new Error(typeof data?.detail === 'string' ? data.detail : `Request failed (HTTP ${response.status}).`)
    error.status = response.status
    throw error
  }
  return data
}

async function request(endpoint, options = {}) {
  const response = await fetch(
    `${API_BASE_URL}${endpoint}`,
    {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
        ...desktopHeaders(),
      },
    }
  )

  return responseJSON(response)
}

export async function explainText(context, signal) {
  const data = await request('/explain', {
    method: 'POST',
    body: JSON.stringify(context),
    signal,
  })

  return data.explanation
}

export async function paraphraseText(context, signal) {
  const data = await request('/paraphrase', {
    method: 'POST',
    body: JSON.stringify(context),
    signal,
  })

  return data.paraphrase
}

export async function saveNote(note) {
  const data = await request('/notes', {
    method: 'POST',
    body: JSON.stringify(note),
  })

  return data.note
}

export async function getNotes(search = '', signal) {
  const query = new URLSearchParams({ search })

  const data = await request(`/notes?${query}`, {
    signal,
  })

  return data.notes
}

export async function deleteNote(noteId) {
  return await request(`/notes/${noteId}`, {
    method: 'DELETE',
  })
}

export function cacheArticle(title, text) {
  return request('/articles/cache', {method: 'POST', body: JSON.stringify({title,text})})
}
export const saveArticle = (title,text) => request('/library',{method:'POST',body:JSON.stringify({title,text})})
export const listArticles = () => request('/library')
export const getArticle = id => request('/library/'+id)
export const renameArticle = (id,label) => request('/library/'+id,{method:'PATCH',body:JSON.stringify({label})})
export const deleteArticle = id => request('/library/'+id,{method:'DELETE'})
export const extractPDF = file => request('/extract-pdf',{method:'POST',body:file,headers:{'Content-Type':'application/pdf'}})

export const savePDF = (file,title) => request('/library/pdf?'+new URLSearchParams({title}),{method:'POST',body:file,headers:{'Content-Type':'application/pdf'}})
export const pdfURL = id => API_BASE_URL+'/library/'+encodeURIComponent(id)+'/pdf'

export function prepareArticle(title, text) {
  return request('/articles/prepare', {method:'POST', body:JSON.stringify({title,text})})
}

export async function streamAI(action, context, signal, onEvent) {
  const response = await fetch(`${API_BASE_URL}/ai/stream/${action}`, {method:'POST', headers:{'Content-Type':'application/json',...desktopHeaders()}, body:JSON.stringify(context), signal})
  if (!response.ok) {
    await responseJSON(response)
  }
  if (!response.body) throw new Error('AI stream unavailable. Please retry.')
  const reader = response.body.getReader(), decoder = new TextDecoder()
  let buffer = '', answer, done = false
  function consume(line) {
    if (!line.trim()) return
    const event = JSON.parse(line)
    if (event.type === 'error') throw new Error(event.message)
    if (event.type === 'done') { answer = event.answer; done = true }
    else if (event.type === 'partial' || event.type === 'status') onEvent(event)
  }
  try {
    while (true) {
      const chunk = await reader.read()
      buffer += decoder.decode(chunk.value, {stream:!chunk.done})
      const lines = buffer.split('\n'); buffer = lines.pop()
      for (const line of lines) consume(line)
      if (chunk.done) { consume(buffer); break }
    }
    if (!done || typeof answer !== 'string' || !answer.trim()) throw new Error('AI stream ended before completion. Please retry.')
    return answer
  } finally { await reader.cancel().catch(()=>{}); reader.releaseLock() }
}

export async function semanticXray(context, signal) {
  const data = await request('/semantic-xray', {method:'POST', body:JSON.stringify(context), signal})
  return data.analysis
}


export const getAISettings = () => request('/ai/settings')
export const testAISettings = (settings,signal) => request('/ai/settings/test',{method:'POST',body:JSON.stringify(settings),signal})
export const saveAISettings = settings => request('/ai/settings',{method:'PUT',body:JSON.stringify(settings)})
export const listAIModels = (settings,signal) => request('/ai/settings/models',{method:'POST',body:JSON.stringify(settings),signal})

export const verifyAIKey = (settings,signal) => request('/ai/settings/verify',{method:'POST',body:JSON.stringify(settings),signal})

export const getUsage = signal => request('/usage', {signal})
export async function downloadOriginalPDF(id, title) {
  const response = await fetch(pdfURL(id), {headers: desktopHeaders()})
  if (!response.ok) throw new Error('Unable to download original PDF.')
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = (title || 'document').replace(/[^\p{L}\p{N} ._-]/gu, '_').replace(/\.pdf$/i, '') + '.pdf'
  document.body.appendChild(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
