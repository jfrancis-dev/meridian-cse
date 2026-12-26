/** The look that the puzzles `argument`, `relation`, `venn`, `switch`, `bars`, `gaps`, `order`, `highlight` and `scenario` share, with the questions of `asks`: what is given, one card at a time, its answers and the reply. */
export const puzzleStyles = `
  :host,
  .after {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
  }
  .halves,
  .halves > div {
    row-gap: 1rem;
  }
  p {
    overflow-wrap: anywhere;
  }
  .prompt {
    font-size: 1.125rem;
    font-weight: 650;
  }
  h2 {
    margin: 0;
    font-size: 1rem;
  }
  .panel,
  .card {
    padding: 0.75rem 1rem;
  }
  .card {
    display: grid;
    gap: 0.5rem;
    border: 2px solid var(--control-line);
    border-radius: 1rem;
    background: var(--card);
  }
  .answers {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
  .answers button {
    flex: 1 1 8.5rem;
  }
  /* They only wait for the button that goes on, so they stay easy to read. */
  .answers button[aria-disabled='true'] {
    opacity: 1;
    cursor: default;
  }
  .after {
    scroll-margin-block: 0.75rem;
  }
`;
