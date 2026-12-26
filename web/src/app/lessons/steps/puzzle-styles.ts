/** The look that every puzzle shares, with the questions of `asks`: what is given, one card at a time, its answers and the reply. */
export const puzzleStyles = `
  :host,
  .after {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;
  }
  .halves,
  .halves > div {
    row-gap: 0.75rem;
  }
  p {
    overflow-wrap: anywhere;
  }
  .prompt {
    font-size: 1.125rem;
    font-weight: 650;
    line-height: 1.35;
    text-wrap: pretty;
  }
  h2 {
    margin: 0;
    font-size: 1rem;
  }
  .panel,
  .card {
    padding: 0.75rem 1rem;
  }
  /* What she is asked now. It has no border, because nothing happens if she taps it. */
  .card {
    display: grid;
    gap: 0.5rem;
    border-radius: 0.75rem;
    background: var(--muted);
    font-weight: 600;
  }
  .answers {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 0.625rem;
  }
  .answers button {
    flex: 1 1 8.5rem;
  }
  /* They only wait for the button that goes on, so they stay easy to read. */
  .answers button[aria-disabled='true'] {
    opacity: 1;
    cursor: default;
  }
  /* What she tried: a sign in the corner, which takes no place, and the colour of the player. */
  .yes,
  .no {
    --edge: var(--sign);
    border-color: var(--sign);
  }
  .yes {
    --sign: var(--right);
    animation: hop 260ms ease-out;
  }
  .no {
    --sign: var(--problem);
    animation: dip 260ms ease-out;
  }
  .yes::after,
  .no::after {
    position: absolute;
    top: 0;
    right: 0.375rem;
    color: var(--sign);
    font-size: 1rem;
    font-weight: 650;
    line-height: 1.375;
  }
  .yes::after {
    content: '✓' / '';
  }
  .no::after {
    content: '✗' / '';
  }
  /* Only up and down, or the row would be wider than the screen for a moment. */
  @keyframes hop {
    40% {
      transform: translateY(-5px);
    }
  }
  @keyframes dip {
    30% {
      transform: translateY(3px);
    }
    65% {
      transform: translateY(-2px);
    }
  }
  .after {
    scroll-margin-block: 0.75rem;
  }
  /* The drawing at the left, and what she does at the right. */
  @media (min-width: 48rem) {
    :host {
      gap: 1.5rem;
    }
    .halves {
      column-gap: 2.5rem;
    }
    .halves,
    .halves > div {
      row-gap: 1rem;
    }
    .prompt {
      max-width: 48rem;
      font-size: 1.375rem;
    }
    .panel {
      padding: 1.25rem 1.5rem;
    }
    .card {
      padding: 1rem 1.25rem;
      font-size: 1.125rem;
    }
  }
`;
