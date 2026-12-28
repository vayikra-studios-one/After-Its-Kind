/** The tutorial's four steps (see WordMatchTutorial.tsx); the narrator reads each title and text. */
export const STEPS = [
  {
    key: 'open',
    title: 'Open a group',
    text: 'Drag a category card into an empty slot at the top. There are fewer slots than groups, so choose well.',
  },
  {
    key: 'sort',
    title: 'Sort its words',
    text: 'Drag the words of that group onto it. Words of one group can also wait together in a column. Cards under the top of a column lie face down until they are uncovered.',
  },
  {
    key: 'clear',
    title: 'Clear the table',
    text: 'When the last word lands, the group leaves with its verses and frees the slot. Clear every group to win.',
  },
  {
    key: 'moves',
    title: 'Mind your moves',
    text: 'Every move, draw and turn of the pile costs one. You start with no helpers: you earn them as you finish levels, and they can rescue a table.',
  },
] as const;

/** What the narrator says for a step. */
export const stepSpoken = (s: (typeof STEPS)[number]) => `${s.title}\n\n${s.text}`;
