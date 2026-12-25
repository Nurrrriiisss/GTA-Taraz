"""Build the offline Taraz game dataset from Overpass JSON. See MAP.md."""
import collections
import json
import math
from pathlib import Path
import sys

import networkx as nx
import shapely as shp

ROOT = Path(__file__).resolve().parents[1]
BOUNDS = (-1900, -2520, 2630, 850)
area = shp.box(*BOUNDS)
lat, lon = 42.870049 + 1068/111132, 71.378705 + 24/(111320*math.cos(math.radians(42.87966)))
meters = 111320*math.cos(math.radians(lat))
def project(p):
    return round((p['lon']-lon)*meters/2,1), round((lat-p['lat'])*111132/2,1)

data = json.loads(Path(sys.argv[1]).read_text())
ways = [(e['id'],e['tags'],[project(p) for p in e['geometry'] if p])
        for e in data['elements'] if e['type']=='way' and 'geometry' in e and 'tags' in e]
# A single-valued bank profile keeps the collision surface and render mesh identical.
# Simplify tight meanders, retaining samples at each road and rail crossing.
river = [(2770,-2700),(2669,-2574),(2572,-2353),(2441,-2169),(2397,-2011),
         (2379,-1960),(2304,-1874),(2296,-1806),(2253,-1763),(2174,-1737),
         (2116,-1561),(2022,-1516),(1991,-1391),(1927,-1382),(1892,-1333),
         (1752,-1272),(1670,-1202),(1671,-1127),(1518,-917),(1358,-580),
         (1332,-454),(1320,-389),(1316,-343),(1326,-242),(1402,-82),
         (1446,-7),(1502,18),(1543,142),(1689,250),(1749,353),(1950,466),
         (2052,561),(2277,585),(2722,765),(3200,1010)]
rail = [(-700,868),(-150,616),(-4,549),(120,492),(210,408),(722,68),
        (914,-117),(1141,-354),(1214,-386),(1287,-390),(1350,-386),
        (1690,-360),(2090,-165),(2660,-120)]
banks = shp.Polygon([(x-10,z) for x,z in river]+[(x+10,z) for x,z in river[::-1]])
widths = {'primary':12,'secondary':10,'tertiary':8,'residential':6,'unclassified':6}
bridges = {183864904:'Жауғаш Батыр көпірі',235551944:'Тектұрмас көпірі',189631773:'Кенесары хан көпірі'}
streets = []
for i,t,p in ways:
    kind=t.get('highway')
    if not kind or len(p)<2 or t.get('access')=='private': continue
    # Combine the parallel northern bridge decks into one playable carriageway.
    if i==602268191: continue
    if i==602268190: p[0]=(2378.4,-2018.1)
    if i==602268192: p[-1]=(2415.2,-1997.3)
    if i in (192538404,654794478,330873773,330873642,330873834): continue
    width=widths.get(kind,6)
    if t.get('oneway')=='yes': width=min(width,6)
    if i in bridges: width=12
    name=bridges.get(i,t.get('name',t.get('name:ru','Taraz'))).replace('Жамбылаект','Жамбыла')
    streets.append((i,name,width,p))
# Widen the station plaza to accommodate the train sequence and vehicle spawns.
streets.extend([
    ('plaza','Vokzalnaya Square',16,[(-136.8,608),(-78.2,469.1),(-52.9,449.9)]),
    ('exit','Vokzalnaya Square',12,[(-52.9,449.9),(-23,496.4)]),
    ('arrival','Baluan Sholak',16,[(-78.2,469.1),(-74,512),(-23,496.4),(70.4,456),(104.9,443.6),(158.3,410.5),(200.3,390)])
])
# Retain shared junctions when reducing the number of intermediate curve points.
uses=collections.Counter(pt for *_,pts in streets for pt in set(pts))
g=nx.Graph()
for i,name,width,pts in streets:
    start=0
    for j in range(1,len(pts)):
        if uses[pts[j]]==1 and j<len(pts)-1: continue
        line=shp.LineString(pts[start:j+1]).simplify(1.5).intersection(area)
        start=j
        for part in shp.get_parts(line):
            if not isinstance(part,shp.LineString): continue
            points=[(round(x,1),round(z,1)) for x,z in part.coords]
            for u,v in zip(points,points[1:]):
                if u==v: continue
                segment=shp.LineString([u,v])
                if i not in bridges and segment.intersects(banks): continue
                g.add_edge(u,v,name=name,width=width,osm=i,weight=segment.length)
g=g.subgraph(max(nx.connected_components(g),key=len)).copy()
roads=[]
for u,v,d in g.edges(data=True):
    roads.append([*u,*v,d['width'],d['name'],str(d['osm']) if d['osm'] in bridges else ''])
assert sum(bool(r[-1]) for r in roads)==3
print(len(roads),'segments')
def nearest(x,z):
    return min(g,key=lambda pt: math.dist(pt,(x,z)))
def circuit(anchors):
    nodes=[nearest(*pt) for pt in anchors]
    result=[]
    for u,v in zip(nodes,nodes[1:]+nodes[:1]):
        pts=nx.shortest_path(g,u,v,weight='weight')
        result.extend(pts[:-1])
    return list(shp.LineString(result+[result[0]]).simplify(1.2).coords)[:-1]
traffic=circuit([(-23,490),(200,390),(970,-294),(1110,-440),(1080,-970),
                 (704.8,-1106.9),(430,-1160),(-3,-1186),(-770,-1170),(-743,-660),(-398,-170),(-53,450)])
race=circuit([(-20,-1189),(-210,-1300),(-460,-1400),(-770,-1170),(-760,-680),(15,-763)])
# Fit oriented rectangles to building footprints. Leave a sidewalk between facades and traffic.
roadShapes=[shp.LineString([r[:2],r[2:4]]).buffer(r[4]/2+1.4,quad_segs=4) for r in roads]
tree=shp.STRtree(roadShapes+[banks.buffer(3),shp.LineString(rail).buffer(9)])
lots=[]
for i,t,p in ways:
    if i in (477133033,218696438,218696462,218696464): continue  # Exclude custom lots from the base mesh
    if not t.get('building') or len(p)<4 or p[0]!=p[-1]: continue
    poly=shp.Polygon(p)
    if poly.area<24 or not area.contains(poly): continue
    rect=poly.minimum_rotated_rectangle
    if rect.geom_type!='Polygon': continue
    c=rect.centroid
    u,v,w=rect.exterior.coords[:3]
    width,depth=math.dist(u,v),math.dist(v,w)
    if width<3 or depth<3 or max(width,depth)>95: continue
    if len(tree.query(rect,predicate='intersects')): continue
    levels=t.get('building:levels','')
    h=min(42,max(5,int(levels)*2.8)) if levels.isdigit() else (5 if poly.area<95 else 10 if poly.area<320 else 15)
    lots.append([round(c.x,1),round(c.y,1),round(width-.8,1),round(depth-.8,1),
                 round(h,1),round(math.atan2(u[1]-v[1],v[0]-u[0]),5),i])
print(len(lots),'footprints')
out=dict(bounds=BOUNDS,lat=lat,lon=lon,river=river,rail=rail,roads=roads,lots=lots,traffic=traffic,race=race)
(ROOT/'src/game/city.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
