/**
 * @fileoverview Curated default books shown in the Onboarding Step 3
 * "Quick Book Taste Check".
 *
 * HOW TO CUSTOMIZE:
 * Add up to 6 (or more—first 6 matching books are shown) meaningful books below.
 * Each entry can be either:
 *   - An ISBN-13 string (e.g. '9780064431781')
 *   - A book/catalog ID string
 *   - A title/author matcher object: { title: 'Where the Wild Things Are', author: 'Maurice Sendak' }
 *
 * When this array is empty (or none of the entries match books in the bundled
 * catalog / library), the wizard automatically selects age-diverse starter picks.
 *
 * @type {ReadonlyArray<string | { title: string, author?: string }>}
 */
export const DEFAULT_TASTE_CHECK_BOOKS = Object.freeze([
  // Example entries (uncomment or replace with your preferred ISBN-13s or titles):
  // '9780064431781',
  // { title: 'Where the Wild Things Are', author: 'Maurice Sendak' },
  // { title: 'The Very Hungry Caterpillar', author: 'Eric Carle' },
  // { title: 'Goodnight Moon', author: 'Margaret Wise Brown' },
]);
