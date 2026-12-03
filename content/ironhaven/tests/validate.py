import json, pathlib, hashlib, csv, struct, xml.etree.ElementTree as ET
from collections import Counter
R=pathlib.Path(__file__).resolve().parents[1]
def load(p):return json.loads(p.read_text())
D={p.stem:load(p) for p in (R/'data').glob('*.json')}
checks=Counter()
def check(ok,label):
 if not ok:raise AssertionError(label)
 checks[label]+=1
 def_unused=None
def index(rows):
 out={r['id']:r for r in rows};check(len(out)==len(rows),'unique collection IDs');return out
I={(k,c):index(v) for k,d in D.items() for c,v in d.items() if isinstance(v,list) and v and all(isinstance(r,dict) and 'id' in r for r in v)}
def ref(k,c,id):
 if id is not None:check(id in I[k,c],f'{k}.{c} references')
for k,c,n in [('vehicles','manufacturers',30),('vehicles','vehicles',150),('brands','brands',100),('campaign','missions',100),('campaign','chapters',10),('characters','characters',75),('properties','properties',100),('economy','jobs',25),('radio','stations',15),('public_services','agencies',5),('phone','apps',20)]:check(len(I[k,c])==n,'expected counts')
loc={l['id']:l for b in D['brands']['brands'] for l in b['locations']};prod={p['id']:b['id'] for b in D['brands']['brands'] for p in b['products']}; districts={(b['name'],d['name']) for b in D['city']['boroughs'] for d in b['districts']}
check(len(loc)==200,'business locations');check(len(districts)==30,'district count')
for v in D['vehicles']['vehicles']:ref('vehicles','manufacturers',v['manufacturer_id']);check(v['price_cents']==v['price_usd']*100,'vehicle currency conversion')
for m in D['campaign']['missions']:
 ref('characters','characters',m['contact_id']);ref('vehicles','vehicles',m['vehicle_id']);ref('campaign','chapters',m['chapter_id']);ref('brands','brands',m['location']['business_id']);check(m['location']['business_location_id'] in loc,'mission location')
 for p in m['prerequisites']:ref('campaign','missions',p);check(p<m['id'],'mission dependency order')
for c in D['characters']['characters']:
 ref('characters','organizations',c['affiliation_id'])
 for r in c['relationships']:ref('characters','characters',r['character_id'])
 for m in c['mission_ids']:ref('campaign','missions',m)
for p in D['properties']['properties']:
 ref('campaign','missions',p['unlock']['mission_id']);ref('characters','characters',p['owner_character_id']);ref('brands','brands',p['owner_business_id']);ref('brands','brands',p['nearby_business_id']);check(p['nearby_business_location_id'] in loc,'property location')
for j in D['economy']['jobs']:
 ref('brands' if j['employer_type']=='brand' else 'characters','brands' if j['employer_type']=='brand' else 'organizations',j['employer_id']);ref('campaign','missions',j['unlock_mission_id']);ref('vehicles','vehicles',j['vehicle_reference_id']);check(j['location_id'] is None or j['location_id'] in loc,'job location')
for a in D['radio']['advertisements']:ref('brands','brands',a['brand_id']);check(prod[a['product_id']]==a['brand_id'],'advertisement product')
for s in D['radio']['stations']:
 check(s['host_id'] in I['characters','characters'] or s['host_id'] in I['radio','new_radio_hosts'],'radio host')
 for a in s['ad_ids']:ref('radio','advertisements',a)
for v in D['radio']['venues']:ref('properties','properties',v['property_id']);ref('radio','stations',v['station_id'])
for a in D['phone']['apps']:
 for id in a['reference_ids']:ref(a['source'].removeprefix('ironhaven_').removesuffix('.json'),a['collection'],id)
for a in D['public_services']['agencies']:
 for c in a['character_ids']:ref('characters','characters',c)
for c in ['facilities','vehicles','transit_routes','dispatch','activities']:
 for r in D['public_services'][c]:ref('public_services','agencies',r['agency_id'])
for v in D['public_services']['vehicles']:ref('vehicles','vehicles',v['base_vehicle_id'])
for r in D['public_services']['transit_routes']:ref('public_services','vehicles',r['vehicle_id'])
for a in D['public_services']['activities']:ref('economy','jobs',a['existing_job_id'])
def walk(x):
 if isinstance(x,dict):
  if 'borough' in x and 'district' in x:check((x['borough'],x['district']) in districts,'district references')
  for k,v in x.items():
   if k.endswith('_cents') and v is not None:check(type(v)==int and v>=0,'integer cents')
   walk(v)
 elif isinstance(x,list):
  for v in x:walk(v)
for d in D.values():walk(d)
for n,h in load(R/'source_checksums.json').items():check(hashlib.sha256((R/'source'/n).read_bytes()).hexdigest()==h,'source integrity')
manifest=load(R/'artwork/manifest.json');check(len(index(manifest['assets']))==176,'artwork count')
for a in manifest['assets']:
 if a['source']:ref(a['source'].removeprefix('ironhaven_').removesuffix('.json'),a['collection'],a['reference_id'])
 for ext in ['svg','png']:
  p=R/'artwork'/a[ext];b=p.read_bytes();check(hashlib.sha256(b).hexdigest()==a['sha256_'+ext],'artwork checksum')
  if ext=='svg':ET.fromstring(b);checks['SVG parse']+=1
  else:check(b[:8]==b'\x89PNG\r\n\x1a\n' and struct.unpack('>II',b[16:24])==(a['width'],a['height']),'PNG dimensions')
for p in (R/'source').glob('*.csv'):
 with p.open(newline='') as f:rows=list(csv.DictReader(f));check(bool(rows),'CSV readback')
print(json.dumps({'status':'PASS','assertions':sum(checks.values()),'checks':dict(checks)},indent=2))
