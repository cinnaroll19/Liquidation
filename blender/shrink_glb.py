"""把 .glb 的頂點資料改成較小的格式（KHR_mesh_quantization；three.js 內建支援）"""
import sys, json, struct, array
b = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); B = b[28 + n:]; A, V = j['accessors'], j['bufferViews']
Q = {'NORMAL': (5120, 'b', 127, 4), 'TEXCOORD_0': (5123, 'H', 65535, 2), 'COLOR_0': (5123, 'H', 65535, 4), 'WEIGHTS_0': (5121, 'B', 255, 4)}; N = {'VEC2': 2, 'VEC3': 3, 'VEC4': 4}; data = [B[v.get('byteOffset', 0):][:v['byteLength']] for v in V]
for m in j['meshes']:
    for p in m['primitives']:
        for k, i in p['attributes'].items():
            a = A[i]
            if k not in Q or a['componentType'] != 5126: continue
            ct, f, mx, w = Q[k]; c = N[a['type']]; src = array.array('f', data[a['bufferView']]); out = array.array(f)
            for r in range(a['count']):
                q = [round(max(-1, min(1, x)) * mx) for x in src[r * c:r * c + c]]
                if k == 'WEIGHTS_0': q[q.index(max(q))] += 255 - sum(q)
                out.extend(q + [mx if k == 'COLOR_0' else 0] * (w - c))
            a['componentType'] = ct; a['normalized'] = True; a.pop('min', 0); a.pop('max', 0); v = V[a['bufferView']]; data[a['bufferView']] = out.tobytes()
            if k == 'COLOR_0': a['type'] = 'VEC4'
            elif w != c: v['byteStride'] = w * out.itemsize
for k in ('extensionsUsed', 'extensionsRequired'): j[k] = sorted(set(j.get(k, [])) | {'KHR_mesh_quantization'})
o = b''
for v, d in zip(V, data): o += b'\0' * (-len(o) % 4); v['byteOffset'] = len(o); v['byteLength'] = len(d); o += d
o += b'\0' * (-len(o) % 4); j['buffers'] = [{'byteLength': len(o)}]; J = json.dumps(j, separators=(',', ':')).encode(); J += b' ' * (-len(J) % 4)
open(sys.argv[2], 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(J) + len(o)) + struct.pack('<I4s', len(J), b'JSON') + J + struct.pack('<I4s', len(o), b'BIN\0') + o)
import zlib; print('縮小後 KB', (28 + len(J) + len(o)) // 1024, '網路壓縮傳輸約 KB', len(zlib.compress(open(sys.argv[2], 'rb').read(), 9)) // 1024)
