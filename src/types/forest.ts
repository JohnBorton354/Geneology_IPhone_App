import { Person } from './person';

/** A single named family tree — its own independent set of people. The
 *  Forest tab manages a collection of these; the List/Tree/Map/Share tabs
 *  all operate on whichever one is currently "active" for editing, and the
 *  Tree tab can additionally render several at once when more than one is
 *  selected. */
export interface FamilyTree {
  id: string;
  name: string;
  /** Assigned once at creation from a fixed palette — used to tint this
   *  tree's nodes/legend swatch when multiple trees are shown together. */
  color: string;
  people: Person[];
}
