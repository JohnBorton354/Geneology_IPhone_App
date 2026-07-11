export interface GeoLabel {
  name: string;
  lat: number;
  lon: number;
}

export const OCEAN_LABELS: GeoLabel[] = [
  { name: 'Pacific Ocean', lat: 0, lon: -160 },
  { name: 'Atlantic Ocean', lat: 5, lon: -35 },
  { name: 'Indian Ocean', lat: -25, lon: 75 },
  { name: 'Arctic Ocean', lat: 84, lon: 0 },
  { name: 'Southern Ocean', lat: -65, lon: 10 },
];

export const LAKE_LABELS: GeoLabel[] = [
  { name: 'Caspian Sea', lat: 41.5, lon: 50.7 },
  { name: 'L. Victoria', lat: -1.0, lon: 33.0 },
  { name: 'L. Superior', lat: 47.7, lon: -87.5 },
  { name: 'L. Baikal', lat: 53.5, lon: 108.0 },
];
