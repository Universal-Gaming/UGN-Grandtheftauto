export const WORLD_SCHEMA = 1;
export const NYC_OPEN_DATA_TERMS = 'https://opendata.cityofnewyork.us/overview/#termsofuse';
export const NYC_OPEN_DATA_POLICY = 'https://www.nyc.gov/content/dam/nycgov/opendata/downloads/open-data-coordinators/NYC_OpenData_TechnicalStandardsManual.pdf';
export const sources = {
  buildings: { id: '5zhs-2jue', author: 'NYC Office of Technology and Innovation', name: 'NYC Building Footprints', metadata: 'https://github.com/CityOfNewYork/nyc-geo-metadata/blob/main/Metadata/Metadata_BuildingFootprints.md', license: 'NYC-Open-Data-Terms' },
  roads: { id: 'inkn-q76z', author: 'NYC Office of Technology and Innovation', name: 'NYC Citywide Street Centerline', metadata: 'https://github.com/CityOfNewYork/nyc-geo-metadata/blob/main/Metadata/Metadata_StreetCenterline.md', license: 'NYC-Open-Data-Terms' },
  land: { id: 'gthc-hcne', author: 'NYC Department of City Planning', name: 'Borough boundaries, water excluded, release 26c', metadata: 'https://www.nyc.gov/content/planning/pages/resources/datasets/borough-boundaries', license: 'NYC-Open-Data-Terms' },
  municipal: { id: 'wh2p-dxnf', author: 'NYC Department of City Planning', name: 'Borough boundaries, water included, release 26c', metadata: 'https://www.nyc.gov/content/planning/pages/resources/datasets/borough-boundaries', license: 'NYC-Open-Data-Terms' },
  terrain: { author: 'USGS National Map 3D Elevation Program', name: '3DEP Bare Earth DEM Dynamic', url: 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer', license: 'US-Public-Domain', licenseUrl: 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits' }
};
export const BOROUGHS = { 1: 'Manhattan', 2: 'Bronx', 3: 'Brooklyn', 4: 'Queens', 5: 'Staten Island' };
