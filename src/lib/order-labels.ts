// Compact labels are for display only. API calls and bank references keep the original ID.
export function orderLabels(ids: string[]) {
  const labels = new Map<string, string>();
  const groups = new Map<string, string[]>();
  for (const id of new Set(ids)) {
    const match = /^HV-[A-Z0-9]+-([A-Z0-9]{6})$/i.exec(id);
    const label = match ? `HV-${match[1]}` : id;
    groups.set(label, [...(groups.get(label) || []), id]);
  }
  for (const [label, matches] of groups) {
    // Never give two different orders the same label.
    for (const id of matches) labels.set(id, matches.length === 1 ? label : id);
  }
  return labels;
}
