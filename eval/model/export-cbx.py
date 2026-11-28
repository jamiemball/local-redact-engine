# Export of CobuildX PII Extractor (ModernBERT/Ettin backbone + linear BIO head) for the browser.
#   1. ONNX export of backbone + head: input_ids, attention_mask [1, T] -> probs [1, T, tags] (softmax included).
#   2. Weight-only int8, as for GLiNER (eval/model/export.py): MatMul weights per output column, the embedding table
#      per row; LayerNorms and the head stay at full precision.
# Usage: .cache/venv/bin/python -I eval/model/export-cbx.py <model dir> <out dir>
import json, os, shutil, sys
import numpy as np, onnx, torch
from onnx import helper, numpy_helper, TensorProto
from safetensors.torch import load_file
from transformers import AutoConfig, AutoModel

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
tags = json.load(open(os.path.join(src, 'pii_config.json')))['tags']

class Tagger(torch.nn.Module):
    def __init__(self):
        super().__init__()
        conf = AutoConfig.from_pretrained(src)
        self.backbone = AutoModel.from_config(conf, attn_implementation='eager')
        self.head = torch.nn.Linear(conf.hidden_size, len(tags))
        self.load_state_dict(load_file(os.path.join(src, 'model.safetensors')))
    def forward(self, input_ids, attention_mask):
        h = self.backbone(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        return self.head(h).softmax(-1)

m = Tagger().eval()
x = torch.tensor([[50281] + list(range(1000, 1300)) + [50282]])
full = os.path.join(out, 'model_fp32.onnx')
torch.onnx.export(m, (x, torch.ones_like(x)), full, input_names=['input_ids', 'attention_mask'], output_names=['probs'],
                  dynamic_axes={'input_ids': {1: 'T'}, 'attention_mask': {1: 'T'}, 'probs': {1: 'T'}}, opset_version=17, dynamo=False)

def consumers(g):
    c = {}
    for n in g.node:
        for i in n.input: c.setdefault(i, []).append(n)
    return c

mo = onnx.load(full); g = mo.graph; c = consumers(g); pre = []
for t in list(g.initializer):
    a = numpy_helper.to_array(t); users = c.get(t.name, [])
    if a.dtype != np.float32 or a.ndim != 2 or a.size < 4096 or not users: continue
    if a.shape[1] == len(tags): continue                                       # the head stays at full precision
    name = t.name
    if all(u.op_type == 'MatMul' and u.input[1] == name for u in users):
        s = np.maximum(np.abs(a).max(axis=0), 1e-12) / 127.0
        q = np.clip(np.round(a / s), -127, 127).astype(np.int8)
        g.initializer.remove(t)
        g.initializer.extend([numpy_helper.from_array(q, name + '_q'), numpy_helper.from_array(s.astype(np.float32), name + '_s'),
                              numpy_helper.from_array(np.zeros(s.shape, np.int8), name + '_z')])
        pre.append(helper.make_node('DequantizeLinear', [name + '_q', name + '_s', name + '_z'], [name], axis=1, name=name + '_dq'))
    elif len(users) == 1 and users[0].op_type == 'Gather' and users[0].input[0] == name:
        s = np.maximum(np.abs(a).max(axis=1), 1e-12) / 127.0
        q = np.clip(np.round(a / s[:, None]), -127, 127).astype(np.int8)
        gather = users[0]; ids = gather.input[1]; o = gather.output[0]
        g.initializer.remove(t)
        g.initializer.extend([numpy_helper.from_array(q, name + '_q'), numpy_helper.from_array(s.astype(np.float32), name + '_s'),
                              numpy_helper.from_array(np.array([-1], np.int64), name + '_axes')])
        idx = list(g.node).index(gather); g.node.remove(gather)
        nodes = [helper.make_node('Gather', [name + '_q', ids], [o + '_q8'], axis=0, name=gather.name + '_q8'),
                 helper.make_node('Cast', [o + '_q8'], [o + '_f'], to=TensorProto.FLOAT, name=gather.name + '_cast'),
                 helper.make_node('Gather', [name + '_s', ids], [o + '_rs'], axis=0, name=gather.name + '_scale'),
                 helper.make_node('Unsqueeze', [o + '_rs', name + '_axes'], [o + '_rs2'], name=gather.name + '_unsq'),
                 helper.make_node('Mul', [o + '_f', o + '_rs2'], [o], name=gather.name + '_dq')]
        for k, n in enumerate(nodes): g.node.insert(idx + k, n)
    else:
        print('left at full precision:', name, a.shape, [u.op_type for u in users])
for n in reversed(pre): g.node.insert(0, n)
onnx.save(mo, os.path.join(out, 'model_int8w.onnx'))
for f in ['tokenizer.json', 'tokenizer_config.json', 'pii_config.json']: shutil.copy(os.path.join(src, f), out)
print({f: os.path.getsize(os.path.join(out, f)) // 1_000_000 for f in os.listdir(out) if f.endswith('.onnx')})
