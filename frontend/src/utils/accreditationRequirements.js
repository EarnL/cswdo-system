export const requirementGroups = [
  { key: 'basic', title: 'Letter of Intent & Center Profile' },
  { key: 'staff', title: 'Staff Qualifications & Trainings' },
  { key: 'facility', title: 'Physical Environment & Facility' },
  { key: 'safety', title: 'Health, Nutrition & Child Safety' },
  { key: 'program', title: 'Curriculum, Routine & Family Linkages' },
  { key: 'documents', title: 'Internal Assessment Team (IAT) & LGU Support' },
];

export function getRequirementStatuses(cdc = {}) {
  return cdc.preopening_readiness || {
    groups: requirementGroups.map(group => ({ ...group, done: false, status: 'Not started' })),
    completedCount: 0,
    readiness: 0,
    complete: false,
  };
}

export function requirementLink(cdcId, groupKey) {
  const aliases = { profile: 'basic', curriculum: 'program' };
  const key = aliases[groupKey] || groupKey;
  return cdcId ? `/cdw/accreditation-requirements/${cdcId}/${key}` : '/cdw/accreditation-requirements';
}
