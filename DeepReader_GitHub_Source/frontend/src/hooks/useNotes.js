import { useState, useRef, useEffect } from 'react'
import { writeAnchor } from '../highlights'
import { saveNote, getNotes, deleteNote } from '../api'

export function useNotes() {
  // Notes state

  const [showNotes, setShowNotes] = useState(false)
  const [notes, setNotes] = useState([])
  const [allNotes, setAllNotes] = useState([])
  const [highlightError, setHighlightError] = useState('')
  const [search, setSearch] = useState('')
  const [notesLoading, setNotesLoading] = useState(false)
  const [notesError, setNotesError] = useState('')
  const [notesVersion, setNotesVersion] = useState(0)

  const [saving, setSaving] = useState(false)
  const [savedIds, setSavedIds] = useState({})
  const savedId = savedIds.explain ?? null
  function setSavedId(id, kind = "explain") { setSavedIds(old=>({...old,[kind]:id})) }
  const [deletingId, setDeletingId] = useState(null)

  const saveRequestRef = useRef(null)
  const saveBusyRef = useRef(false)

  function resetSaved(kind = "explain") { setSavedId(null, kind) }
  function resetNoteSelection() {
    saveRequestRef.current = null
    setSavedIds({})
    setSaving(false)
  }

  useEffect(() => {
    const controller = new AbortController()
    getNotes('', controller.signal).then(result => {
      if (!controller.signal.aborted) { setAllNotes(result); setHighlightError('') }
    }).catch(() => { if (!controller.signal.aborted) setHighlightError('Saved highlights could not be loaded.') })
    return () => controller.abort()
  }, [notesVersion])

  // Load and search notes

  useEffect(() => {
    if (!showNotes) return

    const controller = new AbortController()

    setNotesLoading(true)
    setNotesError('')
    const timer = setTimeout(async () => {

      try {
        const result = await getNotes(
          search,
          controller.signal
        )

        if (!controller.signal.aborted) {
          setNotes(result)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setNotes([])
          setNotesError(err.message)
        }
      } finally {
        if (!controller.signal.aborted) {
          setNotesLoading(false)
        }
      }
    }, 250)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [showNotes, search, notesVersion])

  // Save note

  async function handleSaveNote(context, explanation, setError, article, kind = "explain", language = "en", analysis = null) {
    if (
      !context ||
      !explanation ||
      savedIds[kind] != null ||
      saveBusyRef.current
    ) {
      return
    }

    const requestToken = {}
    saveRequestRef.current = requestToken
    saveBusyRef.current = true

    setSaving(true)
    setError('')

    try {
      const note = await saveNote({
        selectedText: context.selectedText,
        articleTitle: context.articleTitle,
        sentence: context.sentence,
        paragraph: context.paragraph,
        explanation, kind, language, analysis,
      })

      if (Number.isInteger(context.startOffset) && Number.isInteger(context.endOffset)) {
        writeAnchor(note.id, { pdfId: context.pdfId, article: context.pdfId ? undefined : article, title: context.articleTitle, index: context.paragraphIndex, start: context.startOffset, endIndex: context.endParagraphIndex, end: context.endOffset })
      }
      setAllNotes(current => [note, ...current.filter(n => n.id !== note.id)])
      setNotesVersion((value) => value + 1)

      if (saveRequestRef.current === requestToken) {
        setSavedId(note.id, kind)
      }
    } catch (err) {
      if (saveRequestRef.current === requestToken) {
        setError(err.message)
      }
    } finally {
      saveBusyRef.current = false

      if (saveRequestRef.current === requestToken) {
        setSaving(false)
        saveRequestRef.current = null
      }
    }
  }

  // Open notes

  function openNotes() {
    setSearch('')
    setNotes([])
    setNotesError('')
    setNotesLoading(true)
    setShowNotes(true)
  }

  // Delete note

  async function handleDeleteNote(noteId) {
    if (deletingId !== null) return

    const confirmed = window.confirm(
      'Are you sure you want to delete this note?'
    )

    if (!confirmed) return

    setDeletingId(noteId)
    setNotesError('')

    try {
      await deleteNote(noteId)
      writeAnchor(noteId, null)
      setAllNotes(current => current.filter(note => note.id !== noteId))

      setNotes((current) =>
        current.filter((note) => note.id !== noteId)
      )

      setNotesVersion((value) => value + 1)
      setSavedIds(current => Object.fromEntries(Object.entries(current).filter(([,id])=>id !== noteId)))
    } catch (err) {
      setNotesError(err.message)
    } finally {
      setDeletingId(null)
    }
  }

  function formatDate(value) {
    if (!value) return ''

    const date = new Date(
      /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : value.replace(' ', 'T') + 'Z'
    )

    if (Number.isNaN(date.getTime())) {
      return value
    }

    return date.toLocaleString()
  }

  return { savedIds, allNotes, highlightError, setSavedId, showNotes, setShowNotes, notes, search, setSearch, notesLoading, notesError, saving, saved: savedId !== null, deletingId, resetSaved, resetNoteSelection, handleSaveNote, openNotes, handleDeleteNote, formatDate }
}
