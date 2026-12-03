"""Ellipsoidal WGS84 area, independent from runtime UTM rendering math."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'assets/world/.cache/python'))
from geographiclib.geodesic import Geodesic

def ring_area(ring):
    accumulator = Geodesic.WGS84.Polygon()
    for longitude, latitude, *_ in ring:
        accumulator.AddPoint(latitude, longitude)
    return abs(accumulator.Compute(False, True)[2])

def feature_area(feature):
    geometry = feature['geometry']
    polygons = geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]
    return sum(ring_area(polygon[0]) - sum(ring_area(hole) for hole in polygon[1:]) for polygon in polygons)

document = json.load(sys.stdin)
json.dump({str(feature['properties']['borocode']): feature_area(feature) for feature in document['features']}, sys.stdout, sort_keys=True)
