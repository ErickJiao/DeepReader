import {useState,useEffect,useRef} from 'react'
import {getAISettings,testAISettings,saveAISettings,listAIModels,verifyAIKey} from '../api'
import './AISettings.css'
const names={ollama:'Ollama (Local)',openai:'OpenAI',anthropic:'Anthropic Claude',gemini:'Google Gemini',deepseek:'DeepSeek',openrouter:'OpenRouter',groq:'Groq',together:'Together AI',custom:'Custom OpenAI-compatible'}
export default function AISettings({onClose,onSave,firstSetup=false}) {
  const [original,O]=useState(null),[draft,D]=useState(null),[key,K]=useState(''),[show,S]=useState(false),[busy,B]=useState(''),[message,M]=useState(''),[error,E]=useState(''),[consent,C]=useState(false)
  const [models,ML]=useState([])
  const controller=useRef(null)
  const [detecting,DT]=useState(false),[localStatus,LS]=useState('')
  useEffect(()=>{let active=true;const probe=new AbortController();
    getAISettings().then(async v=>{if(!active)return;O(v);D(firstSetup&&!v.configured?{...v,model:''}:v);
      if(!firstSetup||v.configured)return;
      DT(true);LS('Checking local Ollama…');
      const timer=setTimeout(()=>probe.abort(),4000);
      try{const r=await listAIModels({provider:'ollama',base_url:v.presets.ollama,model:''},probe.signal);if(!active)return;ML(r.models);LS(r.models.length?`${r.models.length} installed model(s) detected.`:'Ollama is running, but no models are installed.');if(r.models.length===1)D(d=>d.provider==='ollama'&&!d.model?{...d,model:r.models[0]}:d)}
      catch{if(active)LS('Local Ollama was not detected. Start Ollama or choose a cloud provider.')}
      finally{clearTimeout(timer);if(active)DT(false)}
    }).catch(e=>{if(active)E(e.message)});return()=>{active=false;probe.abort();controller.current?.abort()}},[firstSetup])
  const change=(patch)=>{D(d=>({...d,...patch}));M('');E('')}
  const same=draft&&original&&draft.provider===original.provider&&draft.base_url===original.base_url
  const hasKey=same&&original.has_key
  const cloud=draft?.provider!=='ollama'
  const credentialsReady=draft?.base_url.trim()&&(!cloud||(consent&&(key.trim()||hasKey)))
  const ready=credentialsReady&&draft?.model.trim()
  const payload=()=>({provider:draft.provider,model:draft.model,base_url:draft.base_url,api_key:cloud?(key.trim()||null):null,remember_key:draft.remember_key,json_mode:draft.json_mode})
  async function run(action){B(action);E('');M('');try{if(action==='verify'){controller.current=new AbortController();const r=await verifyAIKey(payload(),controller.current.signal);ML(r.models);M(r.message)}else if(action==='models'){controller.current=new AbortController();const r=await listAIModels(payload(),controller.current.signal);ML(r.models);M(r.models.length?`${r.models.length} models found. Select a model or enter its exact ID.`:'No models listed; enter a model ID manually.')}else if(action==='test'){controller.current=new AbortController();const r=await testAISettings(payload(),controller.current.signal);M(r.message)}else{if(firstSetup&&!cloud)await testAISettings(payload());const r=await saveAISettings(payload());K('');onSave(r)}}catch(e){if(e.name!=='AbortError')E(e.message)}finally{B('');controller.current=null}}
  return <div className="dr-settings-overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onClose()}}>
    <section role="dialog" aria-modal="true" aria-label="AI Settings" className="dr-settings" onKeyDown={e=>{if(e.key==='Escape'&&!busy)onClose()}}>
      <header><h2>{firstSetup?'Welcome to DeepReader':'AI Settings'}</h2><button onClick={onClose} disabled={!!busy} aria-label="Close AI settings">×</button></header>
      {firstSetup&&<div className="dr-cloud-notice"><strong>Choose your AI assistant</strong><p>Local AI uses installed Ollama models. Cloud AI uses your own provider API key. You can also skip setup and read or import documents without AI.</p>{localStatus&&<p role="status">{localStatus}</p>}<small>Get Ollama at ollama.com/download, or obtain a cloud API key from your chosen provider.</small></div>}
      {error&&<p role="alert" className="dr-settings-error">{error}</p>}
      {!draft?<p>{error?'Settings unavailable.':'Loading settings…'}</p>:<>
      <fieldset disabled={!!busy||detecting}>
        <label>AI Provider<select value={draft.provider} onChange={e=>{const p=e.target.value;change({provider:p,base_url:original.presets[p],model:p===original.provider&&original.configured?original.model:'',remember_key:false,json_mode:true});K('');S(false);C(false);ML([])}}>{Object.entries(names).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label>API Base URL<input value={draft.base_url} readOnly={!['custom','ollama'].includes(draft.provider)} onChange={e=>{change({base_url:e.target.value});K('');C(false);ML([])}} placeholder="https://provider.example/v1"/></label>
        <label>Model ID<input autoFocus value={draft.model} onChange={e=>change({model:e.target.value})} placeholder="Exact model ID from your provider" list="dr-provider-models"/><datalist id="dr-provider-models">{models.map(m=><option key={m} value={m}/>)}</datalist></label>
        {models.length>0&&<label>Available models<select value={models.includes(draft.model)?draft.model:''} onChange={e=>change({model:e.target.value})}><option value="">Select a model</option>{models.map(m=><option key={m} value={m}>{m}</option>)}</select></label>}
        {cloud&&<><label>API Key<div className="dr-key-row"><input type={show?'text':'password'} autoComplete="off" spellCheck={false} value={key} onChange={e=>{K(e.target.value);M('');E('')}} placeholder={hasKey?'Saved key •••••••• (leave blank to keep)':'Enter your own API key'}/><button type="button" onClick={()=>S(!show)}>{show?'Hide':'Show'}</button></div></label>
        <label className="dr-check"><input type="checkbox" checked={draft.remember_key} disabled={!original.credential_storage_available&&!draft.remember_key} onChange={e=>change({remember_key:e.target.checked})}/> Remember API key in system credential manager</label>
        <small>{original.credential_storage_available?'Unchecked: key stays in backend memory until restart.':'System credential storage unavailable. Your key stays in memory until the app closes.'}</small>
        {draft.provider!=='anthropic'&&<label className="dr-check"><input type="checkbox" checked={draft.json_mode} onChange={e=>change({json_mode:e.target.checked})}/> Use provider JSON mode (disable if unsupported)</label>}
        <p className="dr-cloud-notice">Cloud requests send selected text and relevant article context to the selected API endpoint. Your provider may charge for requests, including connection tests. Deep Thinking uses streamed answers; native reasoning depends on the model.</p>
        <label className="dr-check"><input type="checkbox" checked={consent} onChange={e=>C(e.target.checked)}/> I understand and agree to send context to this provider.</label></>}
        <small>Provider, endpoint and model preferences persist locally. API keys are never included in article or note exports.</small>
      </fieldset>
      {message&&<p role="status">{message}</p>}
      <small>First verify access or list models, then test generation. A successful key check does not guarantee credits. Choose a free-tier model if your provider offers one.</small>
      <footer>{cloud&&<button disabled={!credentialsReady||!!busy||detecting} onClick={()=>run('verify')}>{busy==='verify'?'Verifying…':'Verify API Key'}</button>}<button disabled={!credentialsReady||!!busy||detecting} onClick={()=>run('models')}>{busy==='models'?'Loading…':'List Models'}</button><button disabled={!ready||!!busy||detecting} onClick={()=>run('test')}>{busy==='test'?'Testing…':'Test Generation'}</button><button className="primary-button" disabled={!ready||!!busy||detecting} onClick={()=>run('save')}>{busy==='save'?'Saving…':firstSetup?'Save & Start Reading':'Save Settings'}</button></footer>
      {(busy==='test'||busy==='models'||busy==='verify')&&<button onClick={()=>controller.current?.abort()}>Cancel test</button>}
      </>}
      {firstSetup&&<button disabled={!!busy} onClick={onClose}>Skip for now — read without AI</button>}
    </section></div>
}
