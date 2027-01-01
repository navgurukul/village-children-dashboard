// Age groups requested by the VCR team for the Dashboard.
// 15+ goes up to the API's maximum age (25).
export const AGE_GROUPS: Record<string, { label: string; ageFrom?: number; ageTo?: number }> = {
  all: { label: 'All Ages' },
  '0-5': { label: '0–5 years', ageFrom: 0, ageTo: 5 },
  '6-14': { label: '6–14 years', ageFrom: 6, ageTo: 14 },
  '15+': { label: '15+ years', ageFrom: 15, ageTo: 25 },
};
