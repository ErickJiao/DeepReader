"""Local-first provider configuration and normalized cloud transport. Secrets stay server-side."""
import json
import os
import hashlib
import re
from pathlib import Path
from contextvars import ContextVar
from dataclasses import dataclass, field
from urllib.parse import urlsplit, quote
import httpx

PRESETS = {
    'ollama': 'http://127.0.0.1:11434',
    'openai': 'https://api.openai.com/v1',
    'anthropic': 'https://api.anthropic.com/v1',
    'gemini': 'https://generativelanguage.googleapis.com/v1beta',
    'deepseek': 'https://api.deepseek.com/v1',
    'openrouter': 'https://openrouter.ai/api/v1',
    'groq': 'https://api.groq.com/openai/v1',
    'together': 'https://api.together.xyz/v1',
    'custom': '',
}
from runtime_paths import data_file
CONFIG = data_file('ai_provider_settings.json')

@dataclass(frozen=True)
class Provider:
    provider: str = 'ollama'
    model: str = 'qwen3:4b'
    base_url: str = PRESETS['ollama']
    api_key: str = field(default='', repr=False)
    remember_key: bool = False
    json_mode: bool = True

    def public(self):
        return dict(provider=self.provider, model=self.model, base_url=self.base_url,
                    has_key=bool(self.api_key), remember_key=self.remember_key, json_mode=self.json_mode)

    def identity(self):
        return [self.provider, self.base_url, self.model, self.json_mode]

    def credential_id(self):
        return hashlib.sha256((self.provider+'\n'+self.base_url).encode()).hexdigest()


def keyring_backend():
    # Never use plaintext or third-party fallback keyrings.
    try:
        import keyring
        k = keyring.get_keyring()
        if type(k).__module__ not in ('keyring.backends.Windows', 'keyring.backends.macOS', 'keyring.backends.SecretService'):
            return None
        return k
    except Exception:
        return None


def make_provider(data, previous=None):
    p = data.get('provider', 'ollama')
    if p not in PRESETS: raise ValueError('Unknown provider.')
    model = str(data.get('model', '')).strip()
    if not model or len(model)>200 or not re.fullmatch(r'[A-Za-z0-9_.:/@+\-]+',model):
        raise ValueError('Enter a valid model ID.')
    url = str(data.get('base_url') or PRESETS[p]).strip().rstrip('/')
    if p not in ('custom','ollama') and url != PRESETS[p]: raise ValueError('Use the official endpoint or select Custom.')
    try:
        parts=urlsplit(url)
        if not parts.hostname or parts.username or parts.password or parts.query or parts.fragment or any(c.isspace() for c in url): raise ValueError()
        if p=='ollama':
            if parts.scheme not in ('http','https') or parts.hostname not in ('localhost','127.0.0.1','::1') or parts.path: raise ValueError()
        elif parts.scheme!='https': raise ValueError()
        _=parts.port
    except ValueError: raise ValueError('Use a valid HTTPS base URL (local Ollama may use HTTP).') from None
    key = data.get('api_key')
    if key is None and previous and previous.provider==p and previous.base_url==url: key=previous.api_key
    key = str(key or '').strip() if p!='ollama' else ''
    if len(key)>4096 or any(ord(c)<33 or ord(c)>126 for c in key): raise ValueError('Invalid API key format.')
    return Provider(p,model,url,key,bool(data.get('remember_key',False)) and p!='ollama',bool(data.get('json_mode',True)))


def load():
    try:
        d=json.loads(CONFIG.read_text(encoding='utf-8')); d.pop('api_key',None)
        p=make_provider(d)
        if p.remember_key:
            k=keyring_backend()
            if k: p=make_provider({**d,'api_key':k.get_password('DeepReader',p.credential_id()) or ''})
        return p
    except Exception: return Provider()

ACTIVE=load()
REQUEST_PROVIDER=ContextVar('request_provider',default=None)

def current(): return REQUEST_PROVIDER.get() or ACTIVE

def identity(): return current().identity()

def save(p):
    global ACTIVE
    k=keyring_backend()
    if p.remember_key and not k: raise ValueError('System credential storage unavailable. Uncheck Remember API key.')
    if p.provider!='ollama' and not p.api_key: raise ValueError('Enter your API key.')
    # Only non-secret settings are written to disk.
    d=p.public(); d.pop('has_key')
    if p.remember_key:
        try: k.set_password('DeepReader',p.credential_id(),p.api_key)
        except Exception: raise ValueError('Could not store API key in system credential manager.') from None
    if ACTIVE.remember_key and k and (not p.remember_key or ACTIVE.credential_id()!=p.credential_id()):
        try: k.delete_password('DeepReader',ACTIVE.credential_id())
        except Exception: raise ValueError('Could not remove previous saved credential.') from None
    tmp=CONFIG.with_suffix('.tmp')
    try:
        with open(tmp,'w',encoding='utf-8') as f: json.dump(d,f)
        os.replace(tmp,CONFIG)
    except OSError: raise ValueError('Could not save provider settings.') from None
    ACTIVE=p
    return p.public()


class ProviderError(ValueError):
    """Only locally authored, credential-safe diagnostic text crosses the API boundary."""


def provider_error(status, data=None):
    err = data.get('error', data) if isinstance(data, dict) else {}
    if not isinstance(err, dict): err = {}
    # Inspect upstream details but never echo arbitrary provider text (may contain secrets).
    hint = ' '.join(str(err.get(k, ''))[:4000] for k in ('message','type','code','status','param')).lower()
    prefix = f'AI provider (HTTP {status}): ' if status else 'AI provider: '
    if any(x in hint for x in ('credit balance','insufficient_quota','insufficient credits','insufficient balance','billing','payment required','out of credits','purchase credits')) or status == 402:
        detail = 'Insufficient API credits or billing limit. Check your provider billing dashboard; API credits are separate from chat subscriptions.'
    elif any(x in hint for x in ('invalid_api_key','invalid api key','api_key_invalid','api key not valid','authentication_error','invalid authentication')) or status == 401:
        detail = 'API key rejected. Check the key, provider and account permissions.'
    elif any(x in hint for x in ('model_not_found','model not found','model does not exist','model_not_available','model_decommissioned','model has been decommissioned')) or status == 404:
        detail = 'Model or API endpoint not found. Use List Models and select an available model ID.'
    elif any(x in hint for x in ('response_format','json mode','json schema','json_schema','json_object','json_validate_failed','failed to generate json')):
        detail = 'JSON response rejected. Try another model or disable provider JSON mode in AI Settings; DeepReader still validates structured responses.'
    elif any(x in hint for x in ('temperature','top_p','top_k','unsupported parameter','unsupported_parameter')):
        detail = 'Model rejected a request parameter. Try another model or update the provider adapter.'
    elif any(x in hint for x in ('context_length_exceeded','context window','maximum context length','prompt is too long')) or status == 413:
        detail = 'Input exceeds the model context limit. Select a shorter passage.'
    elif status == 429 or any(x in hint for x in ('rate_limit','rate limit','resource_exhausted','quota exceeded','quota_exceeded')):
        detail = 'Rate limit or quota reached. Check free-tier usage and limits; retry later if the limit resets.'
    elif status == 403:
        detail = 'Access denied. Check API key permissions, project access and model availability.'
    elif status in (500,502,503,504,529) or 'overloaded_error' in hint:
        detail = 'Provider temporarily unavailable or overloaded. Retry later.'
    elif status == 400:
        detail = 'Request rejected. Check billing, model ID and supported request parameters.'
    else:
        detail = 'Request failed. Check provider status and configuration.'
    return ProviderError(prefix + detail)


def safe_error(exc):
    if isinstance(exc, ProviderError): return str(exc)
    if isinstance(exc,httpx.HTTPStatusError):
        try: data=exc.response.json()
        except Exception: data=None
        return str(provider_error(exc.response.status_code,data))
    if isinstance(exc,httpx.TimeoutException): return 'AI response timed out. Try again or use a faster model.'
    if isinstance(exc,httpx.HTTPError): return 'Unable to connect to AI provider. Check your network and endpoint.'
    return 'AI provider returned an invalid or incomplete response.'


def request_spec(p, system, user, max_tokens, schema=None, stream=False):
    if p.provider!='ollama' and not p.api_key: raise ValueError('API key missing. Open AI Settings.')
    if schema:
        system += '\nReturn only a JSON object matching this schema: '+json.dumps(schema,ensure_ascii=False)
    if p.provider=='anthropic':
        return p.base_url+'/messages', {'x-api-key':p.api_key,'anthropic-version':'2023-06-01'}, dict(model=p.model,system=system,messages=[{'role':'user','content':user}],max_tokens=max_tokens,stream=stream)
    if p.provider=='gemini':
        model=p.model.removeprefix('models/')
        cfg={'maxOutputTokens':max_tokens}
        if schema and p.json_mode: cfg['responseMimeType']='application/json'
        return p.base_url+'/models/'+quote(model,safe='')+(':streamGenerateContent?alt=sse' if stream else ':generateContent'), {'x-goog-api-key':p.api_key}, dict(systemInstruction={'parts':[{'text':system}]},contents=[{'role':'user','parts':[{'text':user}]}],generationConfig=cfg)
    payload=dict(model=p.model,messages=[{'role':'system','content':system},{'role':'user','content':user}],stream=stream)
    payload['max_completion_tokens' if p.provider=='openai' else 'max_tokens']=max_tokens
    if schema and p.json_mode: payload['response_format']={'type':'json_object'}
    if stream and p.provider=='openai': payload['stream_options']={'include_usage':True}
    return p.base_url+'/chat/completions', {'Authorization':'Bearer '+p.api_key},payload


def normalize(p,d):
    if d.get('error'): raise provider_error(None,d)
    if p.provider=='anthropic':
        content=''.join(x.get('text','') for x in d.get('content',[]) if x.get('type')=='text')
        usage=d.get('usage',{}); stop=d.get('stop_reason')
        return dict(message={'content':content},done_reason='stop' if stop in ('end_turn','stop_sequence') else 'length' if stop=='max_tokens' else 'error',prompt_eval_count=usage.get('input_tokens'),eval_count=usage.get('output_tokens'))
    if p.provider=='gemini':
        c=(d.get('candidates') or [{}])[0]; u=d.get('usageMetadata',{}); stop=c.get('finishReason')
        content=''.join(x.get('text','') for x in c.get('content',{}).get('parts',[]) if not x.get('thought'))
        return dict(message={'content':content},done_reason='stop' if stop=='STOP' else 'length' if stop=='MAX_TOKENS' else 'error',prompt_eval_count=u.get('promptTokenCount'),eval_count=u.get('candidatesTokenCount'))
    c=(d.get('choices') or [{}])[0]; u=d.get('usage') or {}; m=c.get('message') or {}
    return dict(message={'content':m.get('content') or ''},done_reason=c.get('finish_reason') or 'error',prompt_eval_count=u.get('prompt_tokens'),eval_count=u.get('completion_tokens'))


async def generate(p,system,user,max_tokens,schema=None):
    url,headers,payload=request_spec(p,system,user,max_tokens,schema)
    try:
        async with httpx.AsyncClient(timeout=180,follow_redirects=False,trust_env=False) as c:
            r=await c.post(url,headers=headers,json=payload); r.raise_for_status(); return normalize(p,r.json())
    except Exception as e: raise ProviderError(safe_error(e)) from None


async def stream(p,system,user,max_tokens):
    url,headers,payload=request_spec(p,system,user,max_tokens,stream=True)
    stop=None; usage={}; terminal=False
    try:
        async with httpx.AsyncClient(timeout=180,follow_redirects=False,trust_env=False) as c:
            async with c.stream('POST',url,headers=headers,json=payload) as r:
                # Streaming HTTP errors must be read before inspecting JSON.
                if hasattr(r, 'is_error') and r.is_error: await r.aread()
                r.raise_for_status()
                async for line in r.aiter_lines():
                    if not line.startswith('data:'): continue
                    data=line[5:].strip()
                    if data=='[DONE]': terminal=True; break
                    if not data: continue
                    d=json.loads(data)
                    if d.get('error') or d.get('type')=='error': raise provider_error(None,d)
                    text=''
                    if p.provider=='anthropic':
                        t=d.get('type'); delta=d.get('delta',{})
                        if t=='message_start': usage['prompt_eval_count']=d.get('message',{}).get('usage',{}).get('input_tokens')
                        elif t=='content_block_start' and d.get('content_block',{}).get('type')=='text': text=d['content_block'].get('text','')
                        elif t=='content_block_delta' and delta.get('type')=='text_delta': text=delta.get('text','')
                        elif t=='message_delta':
                            stop='stop' if delta.get('stop_reason') in ('end_turn','stop_sequence') else 'error'; usage['eval_count']=d.get('usage',{}).get('output_tokens')
                        elif t=='message_stop': terminal=True; break
                    elif p.provider=='gemini':
                        n=normalize(p,d); text=n['message']['content']; candidate=(d.get('candidates') or [{}])[0]
                        if candidate.get('finishReason'): stop=n['done_reason']; terminal=True
                        usage.update({k:v for k,v in n.items() if k.endswith('_count') and v is not None})
                    else:
                        ch=(d.get('choices') or [{}])[0]; text=(ch.get('delta') or {}).get('content') or ''
                        if ch.get('finish_reason'): stop=ch['finish_reason']
                        if d.get('usage'): usage.update(prompt_eval_count=d['usage'].get('prompt_tokens'),eval_count=d['usage'].get('completion_tokens'))
                    if text: yield {'message':{'content':text}}
        if not terminal or stop!='stop': raise ValueError()
        yield {'done':True,'done_reason':'stop',**usage}
    except Exception as e: raise ProviderError(safe_error(e)) from None


async def test(p):
    if p.provider=='ollama':
        try:
            async with httpx.AsyncClient(timeout=15,trust_env=False) as c:
                r=await c.get(p.base_url+'/api/tags'); r.raise_for_status()
                if p.model not in [m.get('name') for m in r.json().get('models',[])]: raise ValueError('Model is not installed in Ollama.')
        except httpx.HTTPError as e: raise ValueError(safe_error(e)) from None
    else:
        schema={'type':'object','properties':{'ok':{'type':'boolean'}},'required':['ok']}
        result=await generate(p,'Return JSON only.','Return {"ok":true}.',256,schema)
        try:
            if result['done_reason']!='stop' or json.loads(result['message']['content']).get('ok') is not True: raise ValueError()
        except Exception: raise ValueError('Connection reached model, but JSON test failed. Check model or JSON mode.') from None
    return {'ok':True,'message':'Connection and model check passed.'}

async def list_models(p):
    if p.provider!='ollama' and not p.api_key: raise ValueError('Enter your API key first.')
    if p.provider=='ollama': url=p.base_url+'/api/tags'; headers={}
    elif p.provider=='anthropic': url=p.base_url+'/models'; headers={'x-api-key':p.api_key,'anthropic-version':'2023-06-01'}
    elif p.provider=='gemini': url=p.base_url+'/models'; headers={'x-goog-api-key':p.api_key}
    else: url=p.base_url+'/models'; headers={'Authorization':'Bearer '+p.api_key}
    try:
        async with httpx.AsyncClient(timeout=30,follow_redirects=False,trust_env=False) as client:
            r=await client.get(url,headers=headers); r.raise_for_status(); data=r.json()
        if p.provider=='ollama': values=[m.get('name') for m in data.get('models',[])]
        elif p.provider=='gemini': values=[m.get('name','').removeprefix('models/') for m in data.get('models',[]) if 'generateContent' in m.get('supportedGenerationMethods',[])]
        else: values=[m.get('id') for m in data.get('data',[])]
        return {'models':sorted(set(m for m in values if isinstance(m,str) and m))[:500]}
    except Exception as e: raise ProviderError(safe_error(e)) from None


async def verify_credentials(p):
    """Probe model-list access without sending a generation request."""
    result=await list_models(p)
    return {'ok':True,'models':result['models'], 'message': ('Local Ollama is reachable.' if p.provider=='ollama' else 'Model-list access succeeded. This does not confirm available credits or generation permission.')}
