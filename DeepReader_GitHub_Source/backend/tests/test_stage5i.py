import asyncio,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import httpx
from fastapi.testclient import TestClient
import ai_providers as p
import ai_service as ai
import semantic_xray as xray
from main import app

class ProviderTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.old=p.ACTIVE; self.addCleanup(setattr,p,'ACTIVE',self.old)
        p.ACTIVE=p.Provider(); ai.ANSWERS.clear(); ai.LOCK=asyncio.Lock()
    def config(self,name,**kw):
        return p.make_provider(dict(provider=name,model='test-model',api_key='secret-test',**kw))
    def test_config_security(self):
        for url in ('http://example.com','https://user:pass@example.com','https://example.com?a=1','https://example.com/#a'):
            with self.assertRaises(ValueError): self.config('custom',base_url=url)
        with self.assertRaises(ValueError): self.config('openai',base_url='https://evil.example')
        self.assertNotIn('secret-test',repr(self.config('openai')))
        self.assertNotIn('secret-test',json.dumps(self.config('openai').public()))
    def test_persistence_without_secret(self):
        with tempfile.TemporaryDirectory() as d, patch.object(p,'CONFIG',Path(d)/'settings.json'):
            conf=self.config('openai'); p.save(conf)
            self.assertNotIn('secret-test',p.CONFIG.read_text())
            self.assertEqual(p.load().model,conf.model); self.assertEqual(p.load().api_key,'')
            self.assertEqual(p.make_provider(dict(provider='openai',model='other'),conf).api_key,'secret-test')
            self.assertEqual(p.make_provider(dict(provider='deepseek',model='other'),conf).api_key,'')
    def test_api_redaction_and_origin(self):
        with tempfile.TemporaryDirectory() as d, patch.object(p,'CONFIG',Path(d)/'settings.json'), TestClient(app) as c:
            body=dict(provider='openai',model='test-model',api_key='secret-test')
            r=c.put('/ai/settings',json=body,headers={'Origin':'https://evil.example'}); self.assertEqual(r.status_code,403)
            r=c.put('/ai/settings',json=body); self.assertEqual(r.status_code,200,r.text); self.assertNotIn('secret-test',r.text)
            self.assertNotIn('secret-test',c.get('/ai/settings').text)
            self.assertEqual(c.get('/ai/settings').json()['has_key'],True)
    def test_request_adapters(self):
        schema={'type':'object'}
        for provider in ('openai','deepseek','openrouter','groq','together','custom','anthropic','gemini'):
            conf=self.config(provider,**({'base_url':'https://example.com/v1'} if provider=='custom' else {})); url,h,body=p.request_spec(conf,'system','user',512,schema)
            self.assertIn('secret-test',str(h)); self.assertNotIn('secret-test',url+str(body)); self.assertIn('JSON',str(body))
            if provider=='anthropic': self.assertTrue(url.endswith('/messages'))
            elif provider=='gemini': self.assertTrue(url.endswith(':generateContent')); self.assertEqual(body['generationConfig']['responseMimeType'],'application/json')
            else: self.assertTrue(url.endswith('/chat/completions')); self.assertEqual(body['response_format']['type'],'json_object')
    def test_cache_isolation(self):
        ctx=dict(selectedText='agency',sentence='Agency refers to autonomy.')
        keys=[]
        for c in (p.Provider(),self.config('openai'),self.config('deepseek'),p.Provider(model='other')):
            p.ACTIVE=c; keys.append((ai.deep_prompt('explain',ctx)[2],xray.build_prompt(ctx)[3]))
        self.assertEqual(len(set(k[0] for k in keys)),4); self.assertEqual(len(set(k[1] for k in keys)),4)
    async def test_fast_cloud_preserves_verification(self):
        p.ACTIVE=self.config('openai'); ctx=dict(selectedText='agency',sentence='Agency refers to autonomy.',language='en',mode='fast')
        async def generate(conf,system,user,tokens,schema):
            self.assertIn('context_match',schema['properties']); return dict(done_reason='stop',message={'content':json.dumps(dict(definition='The capacity to act independently.',context_match=True,needs_more_context=False))})
        with patch.object(p,'generate',generate),patch.object(ai,'lookup') as lookup,patch.object(ai,'learn') as learn:
            self.assertEqual(await ai.answer('explain',ctx),'The capacity to act independently.'); lookup.assert_not_called(); learn.assert_not_called()
    async def test_stream_protocols_and_truncation(self):
        for name,events in [('openai',[{'choices':[{'delta':{'reasoning_content':'hidden'}}]}, {'choices':[{'delta':{'content':'Answer'}}]}, {'choices':[{'finish_reason':'stop'}]},'[DONE]']),('anthropic',[{'type':'content_block_delta','delta':{'type':'thinking_delta','thinking':'hidden'}},{'type':'content_block_delta','delta':{'type':'text_delta','text':'Answer'}},{'type':'message_delta','delta':{'stop_reason':'end_turn'}},{'type':'message_stop'}]),('gemini',[{'candidates':[{'content':{'parts':[{'thought':True,'text':'hidden'},{'text':'Answer'}]},'finishReason':'STOP'}]}])]:
            class Client:
                def __init__(self,**kwargs): pass
                async def __aenter__(self): return self
                async def __aexit__(self,*a): pass
                def stream(self,*a,**kw): return self
                def raise_for_status(self): pass
                async def aiter_lines(self):
                    for e in events: yield 'data: '+(e if isinstance(e,str) else json.dumps(e))
            with patch.object(p.httpx,'AsyncClient',Client):
                out=[x async for x in p.stream(self.config(name),'system','user',100)]
                self.assertEqual(out[0]['message']['content'],'Answer'); self.assertEqual(out[-1]['done_reason'],'stop'); self.assertNotIn('hidden',str(out))
        events=[{'choices':[{'delta':{'content':'Partial'}}]}]
        with patch.object(p.httpx,'AsyncClient',Client):
            with self.assertRaises(ValueError): [x async for x in p.stream(self.config('openai'),'system','user',100)]
    async def test_cloud_warmup_skips_request(self):
        p.ACTIVE=self.config('openai'); key,_=ai.register_article('test','Test article.')
        with patch.object(ai.httpx,'AsyncClient') as client:
            self.assertFalse((await ai.prepare_article(key))['warmup']); client.assert_not_called()
