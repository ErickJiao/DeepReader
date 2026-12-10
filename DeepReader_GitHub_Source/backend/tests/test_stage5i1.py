import json, unittest
from unittest.mock import patch, AsyncMock
import httpx
from fastapi.testclient import TestClient
import ai_providers as p
from main import app

class DiagnosticsTests(unittest.IsolatedAsyncioTestCase):
    def config(self, name='anthropic'):
        return p.make_provider(dict(provider=name, model='test-model', api_key='secret-test'))

    def test_error_categories_and_no_raw_details(self):
        cases=[(400,'Your credit balance is too low','Insufficient API credits'),(429,'insufficient_quota','Insufficient API credits'),(429,'rate_limit_exceeded','Rate limit'),(401,'invalid_api_key','API key rejected'),(403,'permission denied','Access denied'),(404,'not found','Model or API endpoint'),(400,'response_format unsupported','JSON response rejected'),(400,'temperature not supported','request parameter'),(400,'context_length_exceeded','context limit'),(529,'overloaded_error','overloaded'),(400,'unknown error','Request rejected')]
        for status,reason,expected in cases:
            with self.subTest(status=status, reason=reason):
                response=httpx.Response(status,json={'error':{'message':reason+' secret-test arbitrary-private-text'}},request=httpx.Request('POST','https://example.com'))
                e=httpx.HTTPStatusError('secret-test',request=response.request,response=response)
                msg=p.safe_error(e)
                self.assertIn(expected,msg); self.assertNotIn('secret-test',msg); self.assertNotIn('arbitrary-private-text',msg)
    def test_non_json_error(self):
        r=httpx.Response(502,text='secret-test',request=httpx.Request('POST','https://example.com'))
        self.assertIn('overloaded',p.safe_error(httpx.HTTPStatusError('secret-test',request=r.request,response=r)))
    def test_anthropic_payload_omits_sampling(self):
        for stream in (False,True):
            _,_,body=p.request_spec(self.config(),'system','user',256,{'type':'object'},stream=stream)
            self.assertFalse(set(body)&{'temperature','top_p','top_k','response_format'})
    async def test_verify_does_not_generate(self):
        with patch.object(p,'list_models',AsyncMock(return_value={'models':['example']})) as models,patch.object(p,'generate',AsyncMock()) as gen:
            r=await p.verify_credentials(self.config()); self.assertEqual(r['models'],['example']); self.assertIn('does not confirm',r['message']); models.assert_awaited_once(); gen.assert_not_called()
    async def test_real_http_transport_error_handling(self):
        original=httpx.AsyncClient
        def client(**kwargs):
            return original(transport=httpx.MockTransport(lambda req:httpx.Response(400,json={'error':{'message':'Your credit balance is too low secret-test'}})))
        with patch.object(p.httpx,'AsyncClient',client):
            for mode in ('generate','stream'):
                with self.assertRaisesRegex(p.ProviderError,'Insufficient API credits') as cm:
                    if mode=='generate': await p.generate(self.config(),'system','user',256)
                    else: [x async for x in p.stream(self.config(),'system','user',256)]
                self.assertNotIn('secret-test',str(cm.exception))
    async def test_sse_error_event(self):
        original=httpx.AsyncClient
        def client(**kwargs):
            return original(transport=httpx.MockTransport(lambda req:httpx.Response(200,text='data: '+json.dumps({'type':'error','error':{'type':'overloaded_error','message':'secret-test'}})+'\n\n')))
        with patch.object(p.httpx,'AsyncClient',client):
            with self.assertRaisesRegex(p.ProviderError,'overloaded') as cm:
                [x async for x in p.stream(self.config(),'system','user',256)]
            self.assertNotIn('secret-test',str(cm.exception))
    def test_verify_endpoint_accepts_blank_model(self):
        with patch.object(p,'verify_credentials',AsyncMock(return_value={'ok':True,'models':['example'],'message':'Model-list access succeeded.'})) as verify,TestClient(app) as c:
            r=c.post('/ai/settings/verify',json={'provider':'groq','model':'','api_key':'secret-test'})
            self.assertEqual(r.status_code,200,r.text); self.assertNotIn('secret-test',r.text); self.assertEqual(verify.call_args.args[0].model,'model-list')
            r=c.post('/ai/settings/verify',json={'provider':'groq','model':'','api_key':'secret-test'},headers={'Origin':'https://evil.example'})
            self.assertEqual(r.status_code,403)
