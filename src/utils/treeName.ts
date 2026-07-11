import { Person } from '../types/person';

export type TreeNameStyle = 'firstInitialLast' | 'firstName' | 'firstLastInitial' | 'allInitials';

export const TREE_NAME_STYLES: TreeNameStyle[] = [
  'firstInitialLast',
  'firstName',
  'firstLastInitial',
  'allInitials',
];

export const TREE_NAME_STYLE_LABELS: Record<TreeNameStyle, string> = {
  firstInitialLast: 'First Initial + Last Name',
  firstName: 'First Name Only',
  firstLastInitial: 'First Name + Last Initial',
  allInitials: 'All Initials',
};

export function formatTreeName(
  person: { firstName: string; lastName: string },
  style: TreeNameStyle
): string {
  const first = person.firstName?.trim() ?? '';
  const last = person.lastName?.trim() ?? '';
  const firstInitial = first ? `${first[0].toUpperCase()}.` : '';
  const lastInitial = last ? `${last[0].toUpperCase()}.` : '';

  switch (style) {
    case 'firstName':
      return first || last || '?';
    case 'firstLastInitial':
      return [first, lastInitial].filter(Boolean).join(' ') || first || last || '?';
    case 'allInitials':
      return [firstInitial, lastInitial].filter(Boolean).join('') || firstInitial || '?';
    case 'firstInitialLast':
    default:
      return [firstInitial, last].filter(Boolean).join(' ') || first || '?';
  }
}

const EXAMPLE_PERSON: Person = {
  id: '',
  firstName: 'Jane',
  lastName: 'Doe',
  gender: 'unspecified',
};

export function exampleTreeName(style: TreeNameStyle): string {
  return formatTreeName(EXAMPLE_PERSON, style);
}
