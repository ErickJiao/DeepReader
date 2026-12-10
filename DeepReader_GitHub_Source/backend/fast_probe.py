"""Read-only model diagnostic. No model creation or app configuration changes."""
import json, time, re
from pathlib import Path
import httpx
from ai_service import MODEL_NAME
BASE='http://127.0.0.1:11434'
OUT=Path(__file__).with_name('fast_probe_results.json')
TESTS=[('optimize','We need to optimize the algorithm to reduce memory usage.'),('power','Increasing the sample size improves the statistical power of the test.')]
SYSTEM='Define the selected word as used in the sentence. Return only the meaning in one or two short sentences.'

def main():
    report={'model':MODEL_NAME,'metadata':{},'results':[]}
    def save(): OUT.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    with httpx.Client(timeout=180) as c:
        for path,body in [('/api/version',None),('/api/show',{'model':MODEL_NAME}),('/api/ps',None)]:
            try:
                r=c.get(BASE+path) if body is None else c.post(BASE+path,json=body)
                r.raise_for_status(); d=r.json()
                if path=='/api/show': d={k:d.get(k) for k in ('template','parameters','capabilities','details')}
                report['metadata'][path]=d
            except Exception as e: report['metadata'][path]={'error':str(e)}
        save()
        for word,sentence in TESTS:
            user=f'Word: {word}\nSentence: {sentence}'
            common={'model':MODEL_NAME,'stream':False,'keep_alive':'15m','options':{'temperature':0.1,'num_predict':256,'num_ctx':8192}}
            messages=[{'role':'system','content':SYSTEM},{'role':'user','content':user}]
            # Raw prompt bypasses the installed chat template, explicitly closes Qwen3 thinking block.
            raw=f'<|im_start|>system\n{SYSTEM}<|im_end|>\n<|im_start|>user\n{user}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n'
            cases=[('chat_false','/api/chat',dict(common,messages=messages,think=False)),('chat_no_think','/api/chat',dict(common,messages=[messages[0],{'role':'user','content':user+' /no_think'}],think=False)),('raw_closed_think','/api/generate',dict(common,prompt=raw,raw=True)),('chat_true_control','/api/chat',dict(common,messages=messages,think=True,options=dict(common['options'],num_predict=2048)))]
            for label,path,payload in cases:
                start=time.monotonic(); row={'case':label,'word':word}
                try:
                    r=c.post(BASE+path,json=payload);r.raise_for_status();d=r.json();m=d.get('message',{}); answer=m.get('content',d.get('response','')) or ''; thinking=m.get('thinking',d.get('thinking','')) or ''
                    row.update(answer=answer,thinking_chars=len(thinking),suspected_leak=bool(re.search(r'<\/?think>|^(hmm\b|okay\b|let me\b|the user\b|i need to\b|first,? i\b)',answer.strip(),re.I)),**{k:d.get(k) for k in ('load_duration','prompt_eval_duration','eval_duration','total_duration','prompt_eval_count','eval_count','done_reason')})
                except Exception as e: row['error']=str(e)
                row['wall_seconds']=round(time.monotonic()-start,3);report['results'].append(row);save()
                print(f"{word} | {label} | {row['wall_seconds']}s | tokens={row.get('eval_count')} | stop={row.get('done_reason')} | leak={row.get('suspected_leak')}\n{row.get('answer',row.get('error',''))}\n",flush=True)
    print('Saved:',OUT)
if __name__=='__main__': main()
