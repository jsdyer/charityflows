"""Optional cartography refresh. Requires GDAL and Python, outside the monthly build.

Download https://naturalearth.s3.amazonaws.com/50m_cultural/ne_50m_admin_1_states_provinces.zip
and pass the ZIP path. Review label placement if changing the source or projection.
"""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile


def shapes(source):
    if hashlib.sha256(source.read_bytes()).hexdigest() != '61f79e6705e62a55d6bcf698394295a589af5e24a4b2684c6519dd35c1300bf6':
        raise ValueError('Expected Natural Earth 5.1.1')
    with tempfile.TemporaryDirectory() as tmp:
        full, simple = [Path(tmp) / name for name in ('full.json', 'simple.json')]
        subprocess.run(['ogr2ogr','-f','GeoJSON',full,'/vsizip/'+str(source.resolve()),
                        '-where',"adm0_a3='CAN'",'-select','iso_3166_2','-t_srs','EPSG:3347'], check=True)
        # Simplification uses the input units, so project first.
        subprocess.run(['ogr2ogr','-f','GeoJSON',simple,full,'-simplify','4500'], check=True)
        result = {}
        for feature in json.loads(simple.read_text())['features']:
            geom = feature['geometry']
            polys = geom['coordinates']
            if geom['type'] == 'Polygon':
                polys = [polys]
            paths = []
            for polygon in polys:
                for ring in polygon:
                    points = [(round((x-3692121)/7602),round((5240813-y)/7602)) for x,y in ring[:-1]]
                    if len(set(points)) >= 3:
                        paths.append('M'+' '.join(f'{x},{y}' for x,y in points)+'Z')
            result[feature['properties']['iso_3166_2'][3:]] = ''.join(paths)
        assert len(result) == 13 and all(result.values())
        return result


if __name__ == '__main__':
    output = Path(__file__).parents[1] / 'web/groups/map-paths.mjs'
    output.write_text('// Generalized Natural Earth 1:50m Admin 1 v5.1.1 (public domain). See scripts/map_paths.py.\n'
                      'export const paths = '+json.dumps(shapes(Path(sys.argv[1])),indent=2,sort_keys=True)+';\n')
