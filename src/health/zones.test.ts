import { heartRateZones } from '@shared/heart_rate';

describe('heartRateZones', () => {
  it('counts each sample of 10 seconds in its zone, from zone 5 down', () => {
    // Zones of 200: 100–119, 120–139, 140–159, 160–179, 180 and above.
    const zones = heartRateZones([90, 100, 119, 120, 150, 150, null, 179, 180, 199], 200);

    expect(zones).toEqual([
      { zone: 5, from: 180, to: null, seconds: 20 },
      { zone: 4, from: 160, to: 179, seconds: 10 },
      { zone: 3, from: 140, to: 159, seconds: 20 },
      { zone: 2, from: 120, to: 139, seconds: 10 },
      { zone: 1, from: 100, to: 119, seconds: 20 },
    ]);
  });
});
