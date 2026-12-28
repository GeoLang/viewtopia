import { Select } from '@mantine/core';
import { TRAVEL_PROFILE_LABELS, TRAVEL_PROFILES, type TravelProfile } from '../../lib/travelTime';

interface TravelProfileSelectProps {
  value: TravelProfile;
  onChange: (profile: TravelProfile) => void;
}

export function TravelProfileSelect({ value, onChange }: TravelProfileSelectProps) {
  return (
    <Select
      size="xs"
      label="Travel by"
      data={TRAVEL_PROFILES.map((profile) => ({ value: profile, label: TRAVEL_PROFILE_LABELS[profile] }))}
      value={value}
      onChange={(profile) => onChange((profile as TravelProfile | null) ?? 'car')}
      allowDeselect={false}
    />
  );
}
