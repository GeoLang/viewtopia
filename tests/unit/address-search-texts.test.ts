import { describe, expect, it } from 'vitest';
import { addressSearchTexts } from '../../src/lib/addressSearchTexts';

// spelled as the city of toronto parcels spell them
describe('addressSearchTexts', () => {
  it.each([
    ['2300 Yonge Street', '2300 Yonge St'],
    ['45 Overlea Boulevard', '45 Overlea Blvd'],
    ['2400 Bloor Street West', '2400 Bloor St W'],
    ['1800 Sheppard Avenue East', '1800 Sheppard Ave E'],
    ['100 St. Clair Avenue West', '100 St Clair Ave W'],
    ['1 Eglinton Square', '1 Eglinton Sq'],
    ['12 Elm Court', '12 Elm Crt'],
    ['Suite 200, 220 Yonge St', '220 Yonge St'],
    ['Unit 12 3401 Dufferin Street', '3401 Dufferin St'],
    ['#12-3401 Dufferin St', '3401 Dufferin St'],
    ['200-220 Yonge Street', '220 Yonge St'],
    ['3401 Dufferin St, Unit 12', '3401 Dufferin St'],
    ['220 Yonge Street, Toronto, ON', '220 Yonge St'],
  ])('%s also searches %s', (typed, stored) => {
    expect(addressSearchTexts(typed)).toContain(stored);
  });

  it('spells a street type out for parcels stored that way', () => {
    expect(addressSearchTexts('45 Main Blvd')).toContain('45 Main Boulevard');
  });

  it('searches what was typed first', () => {
    expect(addressSearchTexts(' 200-220 Yonge St ')[0]).toBe('200-220 Yonge St');
  });

  it('never cuts a street name that starts like a street type', () => {
    expect(addressSearchTexts('100 St Clair')).not.toContain('100 St');
  });
});
