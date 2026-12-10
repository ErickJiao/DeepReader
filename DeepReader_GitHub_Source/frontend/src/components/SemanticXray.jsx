export default function SemanticXray({ analysis, onWindow, onMaximize, saveAction }) {
  const evidence = Array.isArray(analysis.evidence) ? analysis.evidence.filter(item => item && typeof item.quote === "string") : []
  const sections = [
    ['Meaning in context', analysis.meaning],
    ['Role in the passage', analysis.role],
    ['Connections to surrounding ideas', analysis.connections],
  ]
  return (
    <section className="ai-result" aria-label="Semantic X-ray">
      <div className="xray-result-header"><span className="eyebrow">SEMANTIC X-RAY</span>{onWindow && <div><button type="button" onClick={onWindow} title="Open floating window">Windowed view</button><button type="button" onClick={onMaximize} title="Maximize X-ray">⛶</button></div>}</div>
      {sections.map(([label, value]) => (
        <div key={label} style={{marginTop: 12}}>
          <strong>{label}</strong>
          <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{value}</p>
        </div>
      ))}
      <div style={{marginTop:12}}>
        <strong>Source evidence</strong>
        {evidence.length ? evidence.map((item, index) => (
          <div key={index} style={{borderLeft:'3px solid #999',paddingLeft:10,marginTop:10}}>
            <small>{item.source} · Quote matched</small>
            <blockquote style={{margin:'4px 0',overflowWrap:'anywhere'}}>“{item.quote}”</blockquote>
            <p style={{overflowWrap:'anywhere'}}>{item.interpretation}</p>
          </div>
        )) : <p>No matching quotation returned.</p>}
        {analysis.omittedEvidence > 0 && <small>Unmatched or duplicate quotations omitted.</small>}
      </div>
      {analysis.uncertainty && <div style={{marginTop:12}}><strong>Uncertainty</strong><p style={{overflowWrap:'anywhere'}}>{analysis.uncertainty}</p></div>}
      {saveAction}
      <small>AI interpretations may be imperfect. Quotes are matched to the supplied text, not independently fact-checked.</small>
    </section>
  )
}
