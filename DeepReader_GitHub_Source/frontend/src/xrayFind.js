// Local, approximate English word-family matching; never sends search terms to AI.
const tokenPattern = /[\p{L}\p{M}\p{N}]+/gu
const irregular = { children:'child', men:'man', women:'woman', mice:'mouse', teeth:'tooth', feet:'foot', people:'person', went:'go', gone:'go', ran:'run', written:'write', wrote:'write', took:'take', taken:'take', made:'make', better:'good', best:'good', action:'act', actions:'act', active:'act', activity:'act', activities:'act', actively:'act', activate:'act', activated:'act', activating:'act', activation:'act', analysis:'analyze', analyses:'analyze', analytical:'analyze', analytically:'analyze', analyst:'analyze', analysts:'analyze', reader:'read', readers:'read', readable:'read', readability:'read', developer:'develop', developers:'develop', development:'develop', developments:'develop', developmental:'develop', structural:'structure', structurally:'structure', socialization:'social', socialisation:'social', socialize:'social', socialise:'social', socializing:'social', socialising:'social', socialized:'social', socialised:'social' }
function stem(word) {
  let w = word.toLowerCase()
  if (Object.hasOwn(irregular,w)) return stem(irregular[w])
  if (!/^[a-z]+$/.test(w) || w.length < 4) return w
  if (w.endsWith('ies') && w.length > 4) w = w.slice(0,-3)+'y'
  else if (/(sses|shes|ches|xes|zes|oes)$/.test(w)) w = w.slice(0,-2)
  else if (/[^sui]s$/.test(w) && !w.endsWith('ous')) w = w.slice(0,-1)
  // Common derivational endings, then inflectional endings.
  if (w.endsWith('ly') && w.length > 5) w = w.slice(0,-2)
  if (w.endsWith('ical') && w.length > 6) w = w.slice(0,-2)
  if (w.endsWith('ization') && w.length > 9) w = w.slice(0,-7)+'ize'
  else if (w.endsWith('ation') && w.length > 7) w = w.slice(0,-5)+'ate'
  if (w.endsWith('ied') && w.length > 4) w = w.slice(0,-3)+'y'
  else if (/(ing|ed)$/.test(w) && w.replace(/(ing|ed)$/,'').length >= 3 && /[aeiouy]/.test(w.replace(/(ing|ed)$/,''))) {
    w = w.replace(/(ing|ed)$/,'')
    if (/([bdfgmnprt])\1$/.test(w)) w = w.slice(0,-1)
  }
  if (w.length >= 4 && w.endsWith('e') && !w.endsWith('ee')) w = w.slice(0,-1)
  return w
}
function escapeRegex(value) { return value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&') }
export function findOccurrences(text, query, family = true) {
  const q = query.trim()
  if (!q) return []
  // Word families are limited to single English words. Other scripts and phrases use literal matching.
  if (family && /^[a-z]+$/i.test(q)) {
    const wanted = stem(q)
    return [...text.matchAll(tokenPattern)].filter(m => /^[a-z]+$/i.test(m[0]) && stem(m[0]) === wanted).map(m => ({start:m.index,end:m.index+m[0].length,text:m[0]}))
  }
  const ascii = /^[a-z0-9]/i.test(q), endAscii = /[a-z0-9]$/i.test(q)
  const pattern = q.split(/\s+/).map(escapeRegex).join('\\s+')
  const regex = new RegExp((ascii?'(?<![\\p{L}\\p{M}\\p{N}])':'')+pattern+(endAscii?'(?![\\p{L}\\p{M}\\p{N}])':''),'giu')
  return [...text.matchAll(regex)].map(m=>({start:m.index,end:m.index+m[0].length,text:m[0]}))
}
