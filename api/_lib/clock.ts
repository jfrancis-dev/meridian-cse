/** The only place in `api/` and `shared/` that reads the time (SPEC section 3). Tests pass their own clock. */
export type Clock = () => Date;

export const systemClock: Clock = () => new Date();
