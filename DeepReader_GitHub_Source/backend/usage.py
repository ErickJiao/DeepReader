from collections import deque
from time import time

recent = deque(maxlen=30)
totals = dict(model_requests=0, failed_requests=0, cache_hits=0, input_tokens=0, generated_tokens=0)

def record(kind, data=None, elapsed=0, failed=False):
    d = data or {}
    totals['model_requests'] += 1
    totals['failed_requests'] += int(failed)
    totals['input_tokens'] += d.get('prompt_eval_count') or 0
    totals['generated_tokens'] += d.get('eval_count') or 0
    m = d.get('message') or {}
    row = dict(kind=kind, timestamp=time(), wall_seconds=round(elapsed,3), failed=failed, done_reason=d.get('done_reason'), input_tokens=d.get('prompt_eval_count'), generated_tokens=d.get('eval_count'), thinking_chars=len(m.get('thinking') or ''), answer_chars=len(m.get('content') or ''))
    for k in ('load_duration','prompt_eval_duration','eval_duration','total_duration'):
        row[k.replace('_duration','_seconds')] = round(d[k]/1e9,3) if isinstance(d.get(k),(int,float)) else None
    recent.appendleft(row)
    print('[Usage]',row,flush=True)

def snapshot():
    return {**totals,'recent':list(recent)}
