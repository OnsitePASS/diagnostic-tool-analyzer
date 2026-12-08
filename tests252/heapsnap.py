import json, sys, collections
def load(path):
    d=json.load(open(path)); m=d['snapshot']['meta']; nf=m['node_fields']; ef=m['edge_fields']; nt=m['node_types'][0]; et=m['edge_types'][0]
    N=len(nf); E=len(ef); nodes=d['nodes']; edges=d['edges']; strings=d['strings']
    n=len(nodes)//N; first=[0]*(n+1); ec=nf.index('edge_count'); e=0
    for i in range(n): first[i]=e; e+=nodes[i*N+ec]*E
    first[n]=e
    return d,N,E,nf,ef,nt,et,nodes,edges,strings,n,first
def analyze(path, top=25):
    d,N,E,nf,ef,nt,et,nodes,edges,strings,n,first=load(path)
    it,iname,isz=nf.index('type'),nf.index('name'),nf.index('self_size'); eto,etype,ename=ef.index('to_node'),ef.index('type'),ef.index('name_or_index')
    # retainers
    ret=[[] for _ in range(n)]
    for i in range(n):
        for e in range(first[i],first[i+1],E):
            t=edges[e+eto]//N; ty=et[edges[e+etype]]
            if ty in ('weak',): continue
            nm=edges[e+ename]; nm=strings[nm] if ty not in ('element','hidden') else str(nm)
            ret[t].append((i,ty,nm))
    big=sorted(range(n), key=lambda i:-nodes[i*N+isz])[:top]
    def label(i): return nt[nodes[i*N+it]]+':'+strings[nodes[i*N+iname]][:40]
    for b in big:
        sz=nodes[b*N+isz]
        if sz<1e6: break
        # walk up retainer chain preferring property/context edges
        chain=[]; cur=b; seen=set()
        for _ in range(28):
            rs=[r for r in ret[cur] if r[0] not in seen]
            if not rs: break
            rs.sort(key=lambda r:(r[1] not in ('property','context','element','internal'), r[1]=='internal'))
            r=rs[0]; seen.add(r[0]); chain.append(f"{r[2]}<-{label(r[0])}"); cur=r[0]
        print(round(sz/1e6,1),'MB',label(b),' | ',' / '.join(chain)[:2200])
if __name__=='__main__': analyze(sys.argv[1])
