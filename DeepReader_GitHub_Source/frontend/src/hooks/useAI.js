import { useState, useRef, useEffect } from 'react'
import { explainText, paraphraseText, cacheArticle, streamAI, semanticXray } from '../api'

export function useAI() {
  // AI state

  const [explanation, setExplanation] = useState('')
  const [paraphrase, setParaphrase] = useState('')
  const [xray, setXray] = useState(null)
  const [loading, setLoading] = useState('')
  const [streamPhase, setStreamPhase] = useState('')
  const [error, setError] = useState('')

  const requestRef = useRef(null)
  useEffect(() => () => requestRef.current?.abort(), [])

  // Reset AI results

  function resetAI() {
    requestRef.current?.abort()
    requestRef.current = null

    setExplanation('')
    setParaphrase('')
    setXray(null)
    setLoading('')
    setStreamPhase('')
    setError('')
  }

  function cancelAI() {
    requestRef.current?.abort()
    requestRef.current = null
    if (loading === "explain") setExplanation("")
    if (loading === "paraphrase") setParaphrase("")
    if (loading === "xray") setXray(null)
    setLoading("")
    setStreamPhase("")
    setError("")
  }

  // AI requests

  async function handleAI(action, context, saving, hideToolbar, resetSaved, articleSession) {
    if (!context || requestRef.current || loading || saving) return
    hideToolbar()

    requestRef.current?.abort()

    const controller = new AbortController()
    requestRef.current = controller

    setLoading(action)
    setStreamPhase(context.mode === 'deep' && action !== 'xray' ? 'thinking' : '')
    setError('')

    if (action === 'explain') {
      setExplanation('')
      resetSaved()
    } else if (action === 'xray') {
      setXray(null)
      resetSaved('xray')
    } else {
      setParaphrase('')
      resetSaved('paraphrase')
    }

    try {
      const invoke = action === 'explain' ? explainText : paraphraseText
      async function run() {
        if (!articleSession.promise) articleSession.promise = cacheArticle(articleSession.title, articleSession.text)
        let registration
        try { registration = await articleSession.promise } catch (err) { articleSession.promise = null; throw err }
        if (controller.signal.aborted) return
        const payload = {...context, articleId: registration.articleId}
        if (action === 'xray') return semanticXray(payload, controller.signal)
        if (context.mode === 'deep') return streamAI(action, payload, controller.signal, event => {
          if (requestRef.current !== controller || controller.signal.aborted) return
          if (event.type === 'partial') {
            setStreamPhase('writing')
            if (action === 'explain') setExplanation(event.answer)
            else setParaphrase(event.answer)
          }
        })
        return invoke(payload, controller.signal)
      }
      let result
      try { result = await run() } catch (err) {
        if (err.status !== 404 || controller.signal.aborted) throw err
        articleSession.promise = null
        result = await run()
      }
      if (requestRef.current === controller) {
        if (action === 'explain') setExplanation(result)
        else if (action === 'xray') setXray(result)
        else setParaphrase(result)
      }
    } catch (err) {
      if (
        err.name !== 'AbortError' &&
        requestRef.current === controller
      ) {
        if (action === 'explain') setExplanation('')
        else if (action === 'xray') setXray(null)
        else setParaphrase('')
        setError(
          err.message === 'Failed to fetch'
            ? 'Cannot connect to the backend.'
            : err.message
        )
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null
        setLoading('')
        setStreamPhase('')
      }
    }
  }

  return { setXray, setParaphrase, setExplanation, explanation, paraphrase, xray, loading, streamPhase, error, setError, resetAI, cancelAI, handleAI }
}
