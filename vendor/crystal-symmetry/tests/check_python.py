"""Test the Python extension in its build directory. No downstream solver needed."""
import json
import sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import numpy as np

sys.path.insert(0,sys.argv[1])
import crystal_symmetry as cs

assert Path(cs.__file__).resolve().parent == Path(sys.argv[1]).resolve()
assert cs.catalogue(3,227).position("d").multiplicity == 16
assert [x.key for x in cs.catalogue(3,227).position("d").doublets] == ["G4g","G5g+G6g","Eg"]
c=cs.crystal(3,227,{},np.eye(3),np.zeros(3),False,np.eye(3))
c.set_orbits([cs.seed("d")])
assert len(c.operations)==48 and len(c.sites)==4
assert len(c.exchange(cs.bond(0,1,[0,0,0])).members)==12
eye=np.eye(3,dtype=np.int32)
points=np.array([[.1,.2,.3],[.6,.9,.4]])
edges=[cs.bond(0,1,[1,-1,0]),cs.bond(1,0,[-2,0,0])]
for qs,n in [([[.5,.5,0]],2),([[1/3,1/3,0]],3),([[.5,.5,0],[0,1/3,0]],6),([],5)]:
    columns=eye if qs else np.array([[2,1,0],[-1,2,0],[0,0,1]],dtype=np.int32)
    sc=cs.supercell(2,np.eye(3),points,edges,qs,columns,n)
    assert len(sc.translations)==n and round(abs(np.linalg.det(sc.transform)))==n
    for q in qs:
        k=sc.transform@q
        np.testing.assert_allclose(k,np.rint(k),atol=1e-12)
    for i,b in enumerate(sc.links):
        u=edges[i%len(edges)]
        expected=points[u.b]+u.shift-points[u.a]
        actual=(sc.positions[b.b]+b.shift-sc.positions[b.a])@sc.transform
        np.testing.assert_allclose(actual,expected,atol=1e-12)
    try:
        cs.supercell(2,np.eye(3),points,edges,qs,columns,n-1)
    except ValueError:
        pass
    else:
        raise AssertionError("max_cells was ignored")
if hasattr(cs,"request_json"):
    def dispatch(item):
        return json.loads(cs.request_json(json.dumps(item)))
    assert not dispatch(dict(version=2,op='group_index'))['ok']
    assert len(dispatch(dict(version=1,op="group_index"))["result"])==310
    inputs=json.loads((Path(__file__).parent/'fixtures/studio_symmetry.json').read_text())['examples']
    requests=[dict(version=1,op='expand_orbits',**f['input']) for f in inputs.values()]
    refs=list(map(dispatch,requests))
    with ThreadPoolExecutor(4) as pool:
        assert list(pool.map(dispatch,requests*3))==refs*3
    for reply,fixture in zip(refs,inputs.values()):
        assert reply['ok']
        for key in ['vectors','from_conventional']:
            np.testing.assert_allclose(reply['result'][key],fixture[key],atol=1e-10)
        for a,b in zip(reply['result']['operations'],fixture['operations'],strict=True):
            for key in ['w','t','spin']:
                np.testing.assert_allclose(a[key],b[key],atol=1e-10)
print("Python crystal and supercell checks passed")
