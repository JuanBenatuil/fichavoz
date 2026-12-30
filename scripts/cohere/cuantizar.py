"""Pasa el codificador a 8 bits de a un peso por vez, para no necesitar 8 GB de memoria."""
import onnx,numpy as np,sys
from onnx import helper as h,numpy_helper as nh,TensorProto as T
S,out,N,E=sys.argv[1:5];m=onnx.load(S+'/'+N+'.onnx',load_external_data=False);g=m.graph;I={i.name:i for i in g.initializer}
def read(t):
    e={x.key:x.value for x in t.external_data}
    if not e: return nh.to_array(t)
    return np.fromfile(f"{S}/{e['location']}",dtype=np.float32,count=int(e['length'])//4,offset=int(e.get('offset',0))).reshape(tuple(t.dims))
D=open(out+'/'+E+'.data','wb');pos=0;new=[];nodes=[];done={}
def put(name,a,ty):
    global pos
    D.write(b'\0'*((-pos)%4096));pos+=(-pos)%4096;b=a.tobytes();t=T(name=name,data_type=ty,dims=a.shape,data_location=T.EXTERNAL)
    for k,v in(('location',''+E+'.data'),('offset',str(pos)),('length',str(len(b)))): t.external_data.add(key=k,value=v)
    D.write(b);pos+=len(b);new.append(t)
def small(n,a): new.append(nh.from_array(a,n))
def q(name,W):
    if name not in done:
        s=np.maximum(np.abs(W).max(0),1e-9)/127;put(name+'_q',np.clip(np.rint(W/s),-127,127).astype(np.int8),T.INT8);small(name+'_s',s.astype(np.float32));small(name+'_z',np.zeros(W.shape[1],np.int8));done[name]=1
    return [name+'_q',name+'_s',name+'_z']
cm=cc=0
small('ax_last',np.array([-1],np.int64));small('eps',np.array(1e-6,np.float32))
def row(x,out,qs,bias=None):
    # Cada cuadro se escala por separado: si no, uno muy fuerte deja sin detalle a los demás.
    r=[h.make_node('Abs',[x],[out+'_ab']),h.make_node('ReduceMax',[out+'_ab','ax_last'],[out+'_mx'],keepdims=1),h.make_node('Max',[out+'_mx','eps'],[out+'_sc']),h.make_node('Div',[x,out+'_sc'],[out+'_n']),h.make_node('DynamicQuantizeMatMul',[out+'_n']+qs,[out+'_r'],domain='com.microsoft')]
    if bias: r+=[h.make_node('Mul',[out+'_r',out+'_sc'],[out+'_u']),h.make_node('Add',[out+'_u',bias],[out])]
    else: r+=[h.make_node('Mul',[out+'_r',out+'_sc'],[out])]
    return r
for n in g.node:
    w=I.get(n.input[1]) if len(n.input)>1 else None
    if n.op_type=='MatMul' and w is not None and len(w.dims)==2 and w.data_type==1 and min(w.dims)>=64:
        nodes+=row(n.input[0],n.output[0],q(w.name,read(w)));cm+=1
    elif n.op_type=='Conv' and w is not None and len(w.dims)==3 and w.dims[2]==1 and next((a.i for a in n.attribute if a.name=='group'),1)==1:
        x=n.output[0];nodes+=[h.make_node('Transpose',[n.input[0]],[x+'_t'],perm=[0,2,1]),*row(x+'_t',x+'_m',q(w.name,read(w)[:,:,0].T),n.input[2] if len(n.input)>2 and n.input[2] else None),h.make_node('Transpose',[x+'_m'],[x],perm=[0,2,1])];cc+=1
    else: nodes.append(n)
used={i for n in nodes for i in n.input}
for i in g.initializer:
    if i.name in used:
        a=read(i) if i.external_data else None
        if a is None: new.append(i)
        elif a.nbytes>1024: put(i.name,a,T.FLOAT)
        else: small(i.name,a)
del g.node[:],g.initializer[:];g.node.extend(nodes);g.initializer.extend(new)
if not any(o.domain=='com.microsoft' for o in m.opset_import): m.opset_import.append(h.make_opsetid('com.microsoft',1))
if E=='enc8':
    while len(g.output)>1: g.output.pop()
onnx.save(m,out+'/'+E+'.onnx');print(cm,cc,'MB',pos/1e6)
